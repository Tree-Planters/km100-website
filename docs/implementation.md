# KM100 Website — Current Implementation

What is actually built in this repository today, module by module. Describes
behaviour as shipped, not a roadmap. (The filled-PDF box map has its own
document: [`tesda-dpa-form-1-pdf-implementation-plan.md`](./tesda-dpa-form-1-pdf-implementation-plan.md).)

---

## 1. Purpose

A public marketing site for **KM100 Skills and Training Center, Inc.** (Bogo City,
Cebu) plus a **pre-registration system**: an applicant answers a six-step form,
the system stores the submission, e-mails a reference number and a filled
**TESDA DPA Form 1 / MIS 03-01** PDF, and staff work the submissions from a
dashboard.

## 2. Stack and commands

| | |
| --- | --- |
| Framework | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS v4 (`@theme` tokens in `app/globals.css`), fonts Playfair Display / Inter / Poppins via `next/font` |
| Database | PostgreSQL (Supabase) via Prisma 6 |
| Forms | `react-hook-form` + `@hookform/resolvers` + `zod` |
| PDF | `pdf-lib` (template overlay, no form fields) |
| E-mail | `nodemailer` over SMTP |
| Spreadsheets | dependency-free XLSX writer in `lib/xlsx.ts` |

```bash
npm run dev        # next dev
npm run build      # next build
npm run db:push    # prisma db push (there is no migrations directory)
npm run db:studio  # prisma studio
```

`postinstall` runs `prisma generate`.

**Brand tokens:** `--color-km-orange #f47721`, `--color-km-charcoal #252525`,
`--color-km-warm-white #f5f3ef`; utility classes `font-heading`, `font-brand`,
`font-body`.

## 3. Repository layout

```
app/
  page.tsx, about, admissions, campus-life, contact, gallery,
  programs(/[slug]), scholarships, privacy-policy      public pages
  pre-registration/                                    6-step form + success screen
  dashboard/{,applications,reports}                    staff dashboard
  api/…                                                 seven route files (eight endpoints)
  robots.ts, sitemap.ts                                generated from NEXT_PUBLIC_SITE_URL
components/
  layout, navigation, homepage, programs, campus-life, gallery,
  contact, forms, ui                                   marketing + form UI
  dashboard/                                           sidebar, stat card, list view,
                                                       submission drawer, caches
lib/
  validation.ts, programs.ts, site-config.ts           shared contracts
  tesda-form.ts, tesda-pdf.ts                          documents
  database.ts, email.ts, dashboard.ts, xlsx.ts, utils.ts
  about-content.ts, campus-life.ts, contact-faqs.ts, gallery.ts   page copy
prisma/schema.prisma                                   single model + status enum
assets/tesda-dpa-form-1-latest.pdf                     PDF template
```

## 4. Public site

| Route | Content source / behaviour |
| --- | --- |
| `/` | Hero, about preview, program preview, CTA — composed from `components/homepage/*` |
| `/about`, `/admissions`, `/campus-life`, `/gallery`, `/scholarships` | Copy from `lib/*-content.ts` modules |
| `/programs` | Grid over `lib/programs.ts` |
| `/programs/[slug]` | One program (overview, scope, careers); unknown slug → not found |
| `/contact` | Contact details from `siteConfig`, FAQ list, inquiry form → `POST /api/contact-inquiry` |
| `/privacy-policy` | Static copy |
| `/pre-registration` | The six-step form (§5) |
| `robots.txt`, `sitemap.xml` | Built from `NEXT_PUBLIC_SITE_URL` |

The header's **Student Portal** entry points deliberately do not navigate: every
one opens the same "Coming soon" dialog (`components/navigation/student-portal-trigger.tsx`).

Seven program slugs exist: computer / electronics / electrical engineering
technology, tourism, hospitality, restaurant operations, culinary arts
technology (`lib/programs.ts`). Each entry carries name, short name,
description, image, optional tagline/overview/scope/careers.

## 5. Pre-registration flow

A single client page (`app/pre-registration/page.tsx`) driven by one context
(`use-registration.tsx`) so state, validation and submission live in one place.

| Step | Title | Sections | Fields |
| --- | --- | --- | --- |
| 1 | Name & Address | §1–§2 | last/first/middle/suffix, region → province → city → district → barangay, street, e-mail, mobile, nationality |
| 2 | Personal Information | §3.1–§3.5 | sex, civil status, employment status, employment type, birthdate, birthplace (region → province → city) |
| 3 | Education & Guardian | §3.6–§3.7 | educational attainment, parent/guardian name + address (with "copy my address") |
| 4 | Classification | §4 | multi-select of 24 categories, plus free text when "Others" is ticked |
| 5 | Course & Privacy | §7–§9 | program, scholarship package, acknowledgement, data-privacy consent |
| 6 | Review Answers | — | read-only summary; submit button |

Behaviour:

- **Address cascade** loads regions/provinces/cities/barangays from the public
  `https://psgc.cloud/api/v2` API. NCR is special-cased (no provinces, so
  "Metro Manila" is selected and its cities are loaded); districts are derived
  from the barangay list, falling back to "Lone District".
- **Draft autosave** writes the answers to `localStorage` under
  `km100:pre-registration-draft:v2`, debounced 400 ms, skipped while the form is
  empty, cleared after a successful submit or "Clear form".
- **Duplicate e-mail guard** calls `GET /api/pre-registration/check-email` when
  leaving step 1 and again before submitting; a hit blocks the step with the
  existing reference number. A failed check is non-blocking.
- **Per-step validation** (`validateStep`) runs before "Continue"; jumping ahead
  via the step rail re-validates every earlier step. The first error field is
  scrolled into view.
- **Submit** posts the mapped `PreRegistrationInput` to `POST /api/pre-registration`
  and switches to the success screen, which shows the reference number, the
  next steps (print the form, attach a 1×1 picture, sign and visit admissions)
  and a download button for `/api/applications/{reference}/form`.
- **Success screen** also reports whether the confirmation e-mail was accepted
  (`confirmationEmailSent`), with fallback copy when it was not.

Validation lives in `lib/validation.ts` (`preRegistrationSchema`):

- required: names, mobile (≥7 chars), valid e-mail, nationality, street, barangay,
  district, city, province, region, sex, civil status, employment status,
  birth month/day/year, birth city/province/region, educational attainment,
  parent/guardian name + address, ≥1 classification, program, acknowledgement,
  consent;
- cross-field (`superRefine`): employment type is mandatory when employed or
  underemployed; a free-text value is mandatory when "Others" is selected;
- enums come from the paper form's option lists (sex, civil status, employment
  status/type, 13 attainments, 24 classifications, 4 scholarship packages).

## 6. API surface

| Route | Method | Input | Output |
| --- | --- | --- | --- |
| `/api/pre-registration` | `GET` | `?referenceNumber=` (optional) | without it: `{message}` health text; with it: `{referenceNumber,status,program,createdAt}` or 404 |
| `/api/pre-registration` | `POST` | submission JSON | `201 {referenceNumber, confirmationEmailSent}`; `422 {error, issues}` on validation; `409` when the e-mail exists; `500` on write failure |
| `/api/pre-registration/check-email` | `GET` | `?email=` | `{exists, referenceNumber, program}`; malformed e-mail returns `exists:false`; `no-store` |
| `/api/pre-registration/form` | `POST` | draft JSON | PDF of the draft, built without saving; coerces values (strings capped at 200 chars, ≤30 classifications) |
| `/api/applications` | `GET` | `?status=`, `?program=`, `?q=` | every row newest-first + `total`; `private, no-store`; on DB error returns `500` with an empty list |
| `/api/applications/{referenceNumber}/form` | `GET` | path param | filled PDF from the stored row; 404 when unknown; `private, no-store` |
| `/api/dashboard` | `PATCH` | `{id, status}` | updates the status; on the transition into `ENROLLED` also sends the confirmation e-mail and returns `confirmationEmailSent` |
| `/api/contact-inquiry` | `POST` | `{name,email,subject,message}` | `{ok:true}`; `422` with field errors; e-mail is best effort |

Notes:

- Every route that touches the DB uses the shared Prisma client from
  `lib/database.ts`, which retries transient connection errors (`P1001`,
  `P1002`, `P1008`, `P1017`, `P2024`, plus timeouts) up to 4 times with
  300/600/1200 ms backoff — the Supabase pooler cold start.
- PDF routes declare `runtime = "nodejs"` and `dynamic = "force-dynamic"`; the
  template file is added to `outputFileTracingIncludes` in `next.config.ts` so it
  ships with the server bundle.
- Submissions are never lost to a mail failure: e-mail results are returned, not
  thrown.

## 7. Data model

One table, `PreRegistration`, plus one enum (`prisma/schema.prisma`).

| Group | Columns |
| --- | --- |
| Identity | `id` (cuid), `referenceNumber` (unique), `status` (`PENDING` default), `createdAt`, `updatedAt` |
| Name | `firstName`, `middleName?`, `lastName`, `suffix?`, `civilStatus?`, `sex?`, `nationality?` |
| Employment | `employmentStatus?`, `employmentType?` |
| Birth | `birthMonth?`, `birthDay?`, `birthYear?`, `age?`, `birthCity?`, `birthProvince?`, `birthRegion?` |
| Education & family | `educationalAttainment?`, `parentName?`, `parentAddress?` |
| Classification | `classification` (`String[]`), `classificationOthers?` |
| Scholarship | `scholarshipPackage?` |
| Contact | `email`, `mobile`, `address?`, `sitio?`, `barangay?`, `barangayCode?`, `district?`, `municipality?`, `cityCode?`, `province?`, `provinceCode?`, `region?`, `regionCode?` |
| Derived (kept for exports/e-mails) | `isCurrentlyEnrolled?`, `currentSchool?`, `currentGradeLevel?`, `currentProgram?`, `highestAttainment?` |
| Program & consent | `program` (slug), `acknowledgement` (default false), `consent` (default false) |

Indexes on `email` and `program`. Status flow:
`PENDING → CONTACTED → ENROLLED → ARCHIVED` (any direction is allowed from the
dashboard; only the transition *into* `ENROLLED` triggers e-mail).

Derived on write (`POST /api/pre-registration`):

- `age` — computed from the birthdate when not supplied;
- `isCurrentlyEnrolled` — `YES` when the attainment contains "undergraduate", else `NO`;
- `highestAttainment` — mirrored from `educationalAttainment`;
- `referenceNumber` — `KM100-<year>-<5 base36 chars>`, e.g. `KM100-2026-AB12C`.

## 8. Documents and e-mail

**PDF.** `buildTesdaPdf()` loads `assets/tesda-dpa-form-1-latest.pdf` (a scan
with no AcroForm) and draws the answers at measured coordinates, plus ✗ marks in
the checkboxes; `buildTesdaFormData()` maps a row or draft onto those keys. Values
are uppercased (e-mail preserved), auto-shrunk from the box's base size down to
5 pt, wrapped and aligned per box; region strings are reduced to Roman numerals.
Signature, picture, thumbmark, ULI, disability sections and the suffix stay
blank by design. Byte-level details are in the PDF document.

**E-mail** (`lib/email.ts`, SMTP via `nodemailer`, transport cached per process):

| Function | Trigger | Recipients |
| --- | --- | --- |
| `sendPreRegistrationEmails` | new submission | applicant (plain + HTML details, reference number, PDF attached) and a copy to the school address |
| `sendApplicationConfirmedEmail` | status changed to `ENROLLED` | applicant |
| `sendContactInquiryEmail` | contact form | the inquirer (receipt quoting their message) and the school address |

When `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` are missing the transport is `null`,
a warning is logged and every send returns `false`; callers surface that instead
of failing.

## 9. Dashboard

Client-side pages sharing one cached fetch (`components/dashboard/submission-cache.ts`):
`sessionStorage`-backed, 60 s freshness, hydrate up to 30 min, one in-flight
request shared by all pages, optimistic `applyStatus` after a successful PATCH,
and a manual "Retry Connection" on error.

| Page | What it shows |
| --- | --- |
| `/dashboard` | Four status cards (Pending / Contacted / Ready for Admission / Archived) with share bars, and one card per program; both link into filtered lists |
| `/dashboard/applications` | Search (name, reference, e-mail, mobile, city), program/status selects, calendar day filter with prev/next, 10 rows per page with compact pagination, and a row action that opens the drawer or jumps straight to the form |
| `/dashboard/reports` | CSV and XLSX export of all records (28 columns, frozen bold header, auto-filter, column widths) |

**Submission drawer** (`components/dashboard/submission-drawer.tsx`): reference
number and name header, status buttons that open a confirmation modal
("Confirm status change" with a per-status explanation), a card to view/open the
filled PDF (rendered in an `iframe` overlay), and read-only sections for personal
info, address, education, birthplace/classification/scholarship, program and
consent. `Escape` closes the form, then the modal, then the drawer.

## 10. Configuration

| Variable | Used for |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | Prisma (pooled + direct Supabase connections) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | outbound mail |
| `EMAIL_FROM` | sender display name/address |
| `SCHOOL_NOTIFICATION_EMAIL` | where staff copies go |
| `NEXT_PUBLIC_SITE_URL` | sitemap/robots base URL |
| `NEXT_PUBLIC_STUDENT_PORTAL_URL` | declared but not read — the Student Portal button shows a "Coming soon" dialog instead |
| `NEXT_PUBLIC_GOOGLE_MAPS_EMBED_URL` | optional map on the contact page |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | **declared in `.env.example` but not read anywhere yet** |

Static site text — announcement bar, phone, e-mail, Facebook, address, office
hours — is edited in `lib/site-config.ts`; page copy lives in the `lib/*-content.ts`
modules.

## 11. Known constraints

- **The dashboard has no authentication.** There is no `middleware.ts`; the
  `ADMIN_*` variables are unused, so `/dashboard` and `/api/applications` are open
  to anyone who knows the URL.
- **PDF page size is US Letter** (612 × 792 pt) although the artwork and the
  on-site printing instructions say A4; print at 100% on Letter to keep the
  alignment (details in the PDF document).
- **Address data is fetched from a third-party API** (`psgc.cloud`); when it is
  unreachable the cascade lists stay empty and the application cannot proceed.
- **No server-side pagination.** `/api/applications` returns every row and the
  client filters/paginates in memory; fine at current volume, not at scale.
- **No rate limiting** on the public POST endpoints, and duplicate detection is
  "one pre-registration per e-mail" by query, not a unique constraint.
- **The Student Portal is a placeholder** — a modal notice, with no routes or data
  behind it, and its env var is unused.
- **No automated tests** and no `prisma/migrations` history (schema is applied
  with `db push`).
- Postgres provider is hard-wired in the schema (the comment mentions MySQL, but
  the field types are Postgres-specific, e.g. `String[]`).
