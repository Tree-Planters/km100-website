# TESDA DPA Form 1 (MIS 03-01) — Filled-PDF Implementation Plan

How the KM100 pre-registration system turns one applicant's answers into a filled
**TESDA Learners Profile Form / Registration Form (MIS 03-01, ver. 2021)**, and
what another system must do to produce the same document.

Everything below is taken from the working implementation in this repository
(`lib/tesda-pdf.ts`, `lib/tesda-form.ts`), and the coordinate tables were
re-verified against the template's own content (method in §12).

---

## 1. The idea in one paragraph

The template PDF is a **scan of the paper form with no AcroForm fields**. Nothing
in it is fillable. So the implementation does not "fill form fields" — it
**draws** text and X-marks onto the page at hand-measured positions that match
the printed boxes and checkboxes. Every value and every checkbox therefore needs
an explicit position in millimetres. Those positions are the core asset being
ported; §4–§6 are that map.

---

## 2. Reference implementation

| Piece | File | Role |
| --- | --- | --- |
| Template | `assets/tesda-dpa-form-1-latest.pdf` | 2-page scan, no form fields |
| Renderer | `lib/tesda-pdf.ts` | box table, checkbox table, drawing maths |
| Data mapping | `lib/tesda-form.ts` | stored submission → the 33 field keys the renderer writes |
| Preview endpoint | `app/api/pre-registration/form/route.ts` | `POST` draft JSON → PDF (nothing saved) |
| Stored endpoint | `app/api/applications/[referenceNumber]/form/route.ts` | `GET` by reference → PDF from DB |
| Email attachment | `lib/email.ts` (`sendPreRegistrationEmails`) | builds the same PDF, attaches it |
| Bundling | `next.config.ts` | `outputFileTracingIncludes` so the template ships with the API routes |

Flow:

```
submission row ──▶ buildTesdaFormData() ──▶ buildTesdaPdf(data) ──▶ Uint8Array
   (DB / draft)        (flat, string-only)      (draw on template)     │
                                                                       ├─▶ HTTP response (inline PDF)
                                                                       ├─▶ e-mail attachment
                                                                       └─▶ <iframe> in dashboard drawer
```

Two rules the whole design follows:

1. **Missing data is not an error.** An empty value simply leaves the box blank, like the paper form.
2. **The renderer only ever sees strings** (plus `classification: string[]`), so it has no knowledge of the database, the website, or validation rules.

---

## 3. The template — facts to preserve

| Property | Value |
| --- | --- |
| Pages | 2 |
| MediaBox | `612 × 792 pt` = **215.9 × 279.4 mm (US Letter — not A4)** |
| Form fields | none (`/AcroForm` absent) |
| Page content | a scan wrapped in a Form XObject with a matrix, plus an invisible OCR text layer |
| Artwork size | page 1 drawn `592 × 837 pt`, page 2 `593 × 839 pt` (A4-shaped) |
| Artwork bleed | page 1: x 4.4‥213.1 mm, y −7.8‥287.3 mm; page 2: x 4.1‥212.0 mm, y −11.8‥282.4 mm → the scan extends past the top and bottom of the Letter page and is clipped there |
| Page 1 matrix | `[0.99952 0 0 0.99952 12.4809 −22.52502]` |
| Page 2 matrix | `[0.99415 0 0 0.99415 11.50406 −8.61371]` |

Two consequences for the port:

- All coordinates in this document are **millimetres from the top-left corner of
  the 612 × 792 pt MediaBox** — the space pdf-lib draws in. They already account
  for the form matrix, i.e. they are page coordinates, not artwork coordinates.
- The page size is Letter even though the printed form is A4. Printing at
  **100% / "actual size"** reproduces the paper form correctly; printing with
  "fit to page" scales by ~0.973 and every box drifts. If the receiving system
  insists on an A4 MediaBox, the template must be re-measured — do **not** reuse
  these numbers on a resized page (see §10).

---

## 4. Coordinate system and drawing maths

```
MM = 72 / 25.4                     // 2.834646 pt per mm
pageHeight = 792                   // pt

boxLeft   = x * MM                       // x, w in mm from the page's left edge
boxWidth  = w * MM
boxTop    = pageHeight - y * MM          // y in mm from the page's top edge
boxHeight = h * MM
```

Text is drawn with pdf-lib's `page.drawText(text, { x, y, size, font })`, where
`y` is the **baseline in points from the bottom**. The renderer computes:

```
padX = 1.2 mm          padY = 0.7 mm
usableW = boxWidth  - 2 * padX
usableH = boxHeight - captionInset - 2 * padY      // captionInset is 0 everywhere here

lineHeight = size * 1.16
blockH     = lines.length * lineHeight

// vertical: "top"
firstBaseline = boxTop - padY - size * 0.9
// vertical: "middle" (default)
firstBaseline = boxTop - padY - max(0, (usableH - blockH) / 2) - size * 0.85

// horizontal: "left" • otherwise centred
x = align === "left" ? boxLeft + padX
                     : boxLeft + (boxWidth - textWidth) / 2

// line n of a wrapped value
y = firstBaseline - n * lineHeight
```

Checkbox marks:

```
cx = cx_mm * MM + 0.05 mm          cy = pageHeight - cy_mm * MM - 0.05 mm
half = 0.82 mm                     thickness = 1.05 pt
line 1: (cx-half, cy-half) → (cx+half, cy+half)
line 2: (cx-half, cy+half) → (cx+half, cy-half)
```

That draws a hand-written-looking ✗ whose centre is the measured square centre.

---

## 5. Text boxes per input (25 boxes)

`x`, `y`, `w`, `h` in mm from the top-left of the page. `page` is 0-based.
`size` is the *starting* font size (see the auto-shrink rule in §7).

### Page 1 — Learner/Manpower Profile, Personal Information, Education

| # | key | printed item | x | y | w | h | align | valign | size | lines | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `entryDate` | 1.2 Entry Date (`mm/dd/yy`) | 164.00 | 67.82 | 38.52 | 6.01 | center | middle | 9 | 1 | `clear` — white patch first |
| 2 | `lastName` | 2.1 Name — Last Name, Extension Name | 44.11 | 83.74 | 64.69 | 10.16 | center | middle | 8.5 | 1 | |
| 3 | `firstName` | 2.1 Name — First | 111.59 | 83.57 | 59.86 | 10.16 | center | middle | 8.5 | 1 | |
| 4 | `middleName` | 2.1 Name — Middle | 173.31 | 83.48 | 30.40 | 6.01 | center | middle | 8.5 | 1 | |
| 5 | `street` | 2.2 — Number, Street | 44.20 | 94.23 | 64.69 | 17.53 | left | top | 8 | 3 | tall box |
| 6 | `barangay` | 2.2 — Barangay | 111.76 | 93.98 | 59.77 | 17.53 | left | top | 8 | 3 | tall box |
| 7 | `district` | 2.2 — District | 173.40 | 93.90 | 30.40 | 17.53 | left | top | 8 | 3 | tall, narrow |
| 8 | `city` | 2.2 — City/Municipality | 44.20 | 116.08 | 64.69 | 6.43 | center | middle | 8.5 | 1 | |
| 9 | `province` | 2.2 — Province | 111.76 | 115.91 | 59.86 | 6.43 | center | middle | 8.5 | 1 | |
| 10 | `region` | 2.2 — Region | 173.40 | 115.82 | 30.48 | 6.52 | center | middle | 8.5 | 1 | Roman numeral only (§8) |
| 11 | `emailAccount` | 2.2 — Email Address/Facebook Account | 44.28 | 126.49 | 64.69 | 6.27 | center | middle | 8 | 1 | `preserveCase` |
| 12 | `contactNo` | 2.2 — Contact No. | 111.84 | 126.32 | 59.77 | 10.58 | center | middle | 8.5 | 1 | |
| 13 | `nationality` | 2.2 — Nationality | 173.48 | 126.24 | 30.40 | 10.67 | center | middle | 8.5 | 1 | |
| 14 | `birthMonth` | 3.4 — Month of Birth | 39.79 | 185.25 | 42.08 | 6.69 | center | middle | 8.5 | 1 | |
| 15 | `birthDay` | 3.4 — Day of Birth | 87.21 | 185.17 | 37.08 | 6.69 | center | middle | 8.5 | 1 | |
| 16 | `birthYear` | 3.4 — Year of Birth | 129.62 | 185.08 | 37.08 | 6.69 | center | middle | 8.5 | 1 | |
| 17 | `age` | 3.4 — Age | 172.04 | 185.08 | 31.92 | 6.69 | center | middle | 8.5 | 1 | |
| 18 | `birthCity` | 3.5 — City/Municipality | 39.88 | 200.74 | 63.58 | 6.60 | center | middle | 8.5 | 1 | |
| 19 | `birthProvince` | 3.5 — Province | 107.53 | 200.66 | 55.71 | 6.52 | center | middle | 8.5 | 1 | |
| 20 | `birthRegion` | 3.5 — Region | 166.88 | 200.66 | 37.25 | 6.52 | center | middle | 8.5 | 1 | Roman numeral only (§8) |
| 21 | `parentName` | 3.7 — Parent/Guardian Name | 47.50 | 256.03 | 64.43 | 9.82 | left | middle | 8 | 2 | |
| 22 | `parentAddress` | 3.7 — Complete Permanent Mailing Address | 112.35 | 255.95 | 91.95 | 9.82 | left | middle | 7.5 | 2 | widest box |

### Page 2 — Course, scholarship, "Others" specification

| # | key | printed item | x | y | w | h | align | valign | size | lines |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 23 | `course` | 7. Name of Course/Qualification | 12.00 | 111.25 | 192.00 | 7.54 | left | middle | 10 | 1 |
| 24 | `scholarship` | 8. If Scholar, What Type of Scholarship Package | 12.00 | 124.54 | 192.00 | 7.70 | left | middle | 9.5 | 1 |
| 25 | `classificationOthers` | 4. … Others: (Please Specify) | 157.50 | 61.30 | 38.00 | 3.90 | left | middle | 7 | 1 |

> `course` and `scholarship` are full-width writing lines under their printed
> section headings; `classificationOthers` is the short blank after "Others:".

---

## 6. Checkboxes per input (58 anchors)

The anchor is the **centre** of the printed square. The renderer ticks one
anchor per matching answer (`cx`, `cy` in mm).

### §3.1 Sex (page 1)

| key | value | cx | cy |
| --- | --- | --- | --- |
| `sex` | Male | 17.65 | 157.72 |
| `sex` | Female | 17.70 | 161.85 |

### §3.2 Civil Status (page 1)

| key | value | cx | cy |
| --- | --- | --- | --- |
| `civilStatus` | Single | 50.63 | 157.67 |
| `civilStatus` | Married | 50.67 | 161.80 |
| `civilStatus` | Separated/Divorced/Annulled | 50.67 | 165.92 |
| `civilStatus` | Widow/er | 50.72 | 169.98 |
| `civilStatus` | Common Law/Live-in | 50.72 | 174.10 |

### §3.3 Employment Status / Employment Type (page 1)

| key | value | cx | cy |
| --- | --- | --- | --- |
| `employmentStatus` | Wage-Employed | 100.25 | 161.67 |
| `employmentStatus` | Underemployed | 100.25 | 165.85 |
| `employmentStatus` | Self-Employed | 100.25 | 178.10 |
| `employmentStatus` | Unemployed | 100.25 | 181.79 |
| `employmentType` | None | 145.03 | 161.60 |
| `employmentType` | Regular | 169.93 | 161.60 |
| `employmentType` | Casual | 145.03 | 165.80 |
| `employmentType` | Job Order | 169.93 | 165.80 |
| `employmentType` | Probationary | 145.03 | 169.85 |
| `employmentType` | Permanent | 169.93 | 169.85 |
| `employmentType` | Contractual | 145.03 | 173.98 |
| `employmentType` | Temporary | 169.93 | 173.98 |

> The two employment columns are printed side-by-side: odd rows are the left
> column (None/Casual/Probationary/Contractual), even rows the right column.

### §3.6 Educational Attainment Before the Training (page 1)

| value | cx | cy |
| --- | --- | --- |
| No Grade Completed | 15.32 | 222.53 |
| Elementary Undergraduate | 15.32 | 229.39 |
| Elementary Graduate | 15.32 | 234.66 |
| High School Undergraduate | 15.41 | 241.57 |
| High School Graduate | 15.41 | 248.49 |
| Junior High (K-12) | 67.78 | 222.41 |
| Senior High (K-12) | 67.78 | 229.27 |
| Post-Secondary Non-Tertiary/Technical Vocational Course Undergraduate | 67.78 | 234.52 |
| Post-Secondary Non-Tertiary/Technical Vocational Course Graduate | 67.78 | 241.45 |
| College Undergraduate | 145.16 | 222.34 |
| College Graduate | 145.20 | 229.20 |
| Masteral | 145.16 | 234.52 |
| Doctorate | 145.20 | 241.45 |

### §4 Learner/Trainee/Student Classification (page 2) — multi-select

| value | cx | cy |
| --- | --- | --- |
| 4Ps Beneficiary | 14.52 | 17.35 |
| Displaced Workers | 14.52 | 24.17 |
| Family Members of AFP and PNP Wounded-in-Action | 14.52 | 30.34 |
| Industry Workers | 14.52 | 38.06 |
| Out-of-School-Youth | 14.52 | 44.30 |
| Rebel Returnees/Decommissioned Combatants | 14.52 | 50.17 |
| TESDA Alumni | 14.52 | 58.19 |
| Victim of Natural Disasters and Calamities | 14.52 | 65.06 |
| Agrarian Reform Beneficiary | 77.13 | 17.28 |
| Drug Dependents/Surrenderees/Surrenderers | 77.13 | 22.45 |
| Farmers and Fishermen | 77.13 | 31.92 |
| Inmates and Detainees | 77.13 | 37.99 |
| Overseas Filipino Workers (OFW) Dependent | 77.13 | 42.60 |
| Returning/Repatriated Overseas Filipino Workers (OFW) | 77.13 | 50.10 |
| TVET Trainers | 77.13 | 58.19 |
| Wounded-in-Action AFP & PNP Personnel | 77.13 | 65.01 |
| Balik Probinsya | 141.86 | 17.35 |
| Family Members of AFP and PNP Killed-in-Action | 141.86 | 22.45 |
| Indigenous People & Cultural Communities | 141.86 | 31.92 |
| MILF Beneficiary | 141.86 | 37.99 |
| RCEF-RESP | 141.86 | 44.23 |
| Student | 141.86 | 51.75 |
| Uniformed Personnel | 141.86 | 58.19 |
| Others | 141.86 | 63.36 |

> Row spacing is *not* uniform (the printed labels wrap to two lines in places),
> which is why each anchor is measured individually instead of derived.

### §9 Privacy consent (page 2)

| key | value | cx | cy |
| --- | --- | --- | --- |
| `consentAgree` | Agree | 74.80 | 158.67 |
| `consentAgree` | Disagree | 112.71 | 158.67 |

---

## 7. Filling rules (reproduce these exactly)

**Font.** `Helvetica-Bold` (a standard-14 font, WinAnsi encoding), black.
Consequence: characters outside WinAnsi throw — sanitise or transliterate names
with unusual scripts before drawing. This is why values are uppercased: it
matches the paper convention of block-letter answers.

**Case.** Every value is uppercased unless the box is marked `preserveCase`.
Only `emailAccount` is preserved.

**Auto-fit.** Start at the box's `size`; if the value does not fit `usableW` or
exceeds `maxLines`, decrease by 0.25 pt (floor 5 pt) and re-wrap. After the loop
the result is truncated to `maxLines` — overflow is dropped, not ellipsised.

**Wrapping.** Split on whitespace, greedily add words while the line fits
`usableW`. A single word wider than the box is kept on its own line (the shrink
loop handles it).

**Clearing.** `entryDate` paints white over the printed `mm/dd/yy`: a rectangle
inset 0.5 mm inside the measured box, drawn before the text. If the template
changes, re-check this patch — a white sliver over a printed rule is the first
visible symptom of a mis-measured box.

**Answer matching.** Checkbox values are matched after normalising: lowercase and
strip every non-alphanumeric character. Two normalised strings match when equal,
or when both are ≥ 6 characters and one is a prefix of the other (tolerates
"Wage Employed" vs "Wage-Employed"). Accepts a string, an array (any hit wins),
or a boolean (true counts as "Agree").

**Vertical placement.** Long address boxes are `top`-aligned so text starts at the
top rule; everything else is vertically centred in its box.

---

## 8. Region values are abbreviated

The Region boxes on §2.2 and §3.5 are only 30–37 mm wide, so `region` and
`birthRegion` are reduced before drawing (`regionRoman`):

| Input | Drawn |
| --- | --- |
| `Region VII (Central Visayas)` | `VII` |
| `VII` / `XII` / `BARMM`-style leftovers | as typed, uppercased |
| `National Capital Region` | `NCR` |
| `Cordillera Administrative Region` | `CAR` |
| `Negros Island Region` | `NIR` |
| anything containing `MIMAROPA` | `MIMAROPA` |
| anything with a `(ACRONYM)` | the acronym |
| fallback | the value with a trailing "region" removed |

---

## 9. Where each value comes from (source mapping)

`buildTesdaFormData(source)` flattens a submission (or a live form draft) into the
33 keys. Multi-table: the left column is the PDF key, the middle column is what
the source object may carry, the right column is the transformation.

| PDF key | Source field(s), in priority order | Transformation |
| --- | --- | --- |
| `entryDate` | `options.entryDate` → `createdAt` → now | `mm/dd/yyyy`, zero-padded |
| `lastName` | `lastName` | trim |
| `firstName` | `firstName` | trim |
| `middleName` | `middleName` | trim |
| `street` | `street` → `address` → `sitio` | trim |
| `barangay` | `barangay` | trim |
| `district` | `district` | trim |
| `city` | `city` → `municipality` | trim |
| `province` | `province` | trim |
| `region` | `region` | §8 abbreviation |
| `emailAccount` | `emailAccount` → `email` | as typed (case preserved) |
| `contactNo` | `contactNo` → `mobile` | trim |
| `nationality` | `nationality` | trim |
| `sex` | `sex` | tick |
| `civilStatus` | `civilStatus` | tick |
| `employmentStatus` | `employmentStatus` | tick |
| `employmentType` | `employmentType` | tick (blank when not employed) |
| `birthMonth` | `birthMonth` | number → string, no padding |
| `birthDay` | `birthDay` | number → string, no padding |
| `birthYear` | `birthYear` | number → string |
| `age` | `age` → computed from birth date | whole years, blank if incomplete |
| `birthCity` | `birthCity` | trim |
| `birthProvince` | `birthProvince` | trim |
| `birthRegion` | `birthRegion` | §8 abbreviation |
| `educationalAttainment` | `educationalAttainment` → `highestAttainment` | tick |
| `parentName` | `parentName` | trim |
| `parentAddress` | `parentAddress` | trim |
| `classification` | `classification` | always an array (string is wrapped) |
| `classificationOthers` | `classificationOthers` | trim |
| `course` | `program` (slug) | resolved to the program's display name |
| `scholarship` | `scholarshipPackage` → `scholarship` | trim |
| `consentAgree` | `consent === true` | `"Agree"`, otherwise empty |

Keys present in the data contract but **never drawn**: `referenceNumber`, `uli`,
`extension` (the paper's suffix box is not in the measured map — see §10).

---

## 10. Deliberately blank, and known quirks

Left blank by design (matches sending a half-completed paper form):

- §5 Type of Disability and §6 Causes of Disability — "to be filled up by the TESDA personnel".
- §10 signature block: applicant signature, date accomplished, 1×1 picture, right thumbmark.
- 1.1 ULI — issued by TESDA.
- §9 `Disagree` — the app only ever stores consent, so only `Agree` is ever ticked.

Quirks worth knowing before porting:

1. **Letter vs A4.** MediaBox is Letter, artwork is A4-shaped and bleeds off the
   page. Print at 100% on Letter. "Fit to A4" shrinks everything by ~2.7% and
   every box drifts.
2. **Suffix is collected but not printed.** `suffix`/`extension` has no box. If
   the new system must print it, append it to the last name (e.g. `DELA CRUZ JR.`)
   or measure a new box.
3. **Long e-mails shrink, not truncate.** The e-mail box is 64.69 mm wide and
   single-line; at 5 pt a long address can still overflow the box.
4. **`classificationOthers` is tiny** — 38 × 3.9 mm at 7 pt; the printed
   "(Please Specify)" rule sits directly under it.
5. **No ellipsis anywhere.** Overlong values are silently clipped to `maxLines`.
6. **`pdf-lib` writes the template unchanged** apart from the drawn marks; there
   is nothing to "flatten" because the template has no form fields.

---

## 11. Porting plan

### Phase 0 — Decide the strategy
- **Option A (recommended): reuse the identical template file and these exact
  numbers.** Same PDF, same MediaBox, same coordinates → byte-for-byte the same
  layout as this system. Only the language/framework changes.
- Option B: rebuild the form. Then every coordinate in §5–§6 must be re-measured
  (use §12) and confirmed on the new template; do not mix tables.

Acceptance for Phase 0: a decision recorded, and the template copied into the new
project's asset directory (source control, not generated at build time).

### Phase 1 — Assets and library
1. Add `assets/tesda-dpa-form-1-latest.pdf` to the new project.
2. Add a PDF library that can load a template, embed a standard font and draw
   text, lines and rectangles (here: `pdf-lib@1.17`).
3. Make sure the template is actually present at runtime in serverless/packaged
   deployments (this repo needs `outputFileTracingIncludes` in `next.config.ts`).
   Resolve the path from the project root, not from the module's directory.

### Phase 2 — Data mapping layer
Port `buildTesdaFormData` (§9) as a pure function: submission → flat string
record. Keep the fallbacks in the same priority order, keep `classification` as
an array, keep "missing = empty". Unit-test the fallbacks and the three
derivations (entry date, age, program label).

### Phase 3 — Renderer
Port, in this order:
1. the box table (§5) and tick table (§6) as data, not code;
2. `normalize` / `same` / `isChecked` (§7);
3. `wrapLines` + the auto-shrink loop;
4. `drawField` (clear → wrap → align → baseline);
5. `drawTick`;
6. `regionRoman` (§8);
7. the orchestrator: load template → loop boxes → loop ticks → return bytes.

Keep the tables flat and typed so a future re-measurement touches data only.

### Phase 4 — Endpoints
Two endpoints, matching this system's behaviour:

| Route | Method | Input | Notes |
| --- | --- | --- | --- |
| `/api/pre-registration/form` | `POST` | draft JSON, coerced (`String()` each key, 200-char cap, `classification` capped at 30 entries) | builds without saving; `Cache-Control: no-store` |
| `/api/applications/{reference}/form` | `GET` | reference number | reads the stored row, 404 when unknown; `Cache-Control: private, no-store` |

Both respond `Content-Type: application/pdf` and
`Content-Disposition: inline; filename="…"` so the browser previews rather than
downloads. Failures return JSON with a 500 and log the error server-side.

### Phase 5 — Calibration and acceptance
Run §12 on the new system, then verify against this checklist:

- [ ] A submission with every field filled produces marks in **all 25 boxes** and the expected **ticks**.
- [ ] A minimal submission (only the required fields) produces no stray marks and no exceptions.
- [ ] A 3-line street address fills the tall box without touching the printed caption below it.
- [ ] `Region VII (Central Visayas)` prints `VII` in both region boxes.
- [ ] A 40-character e-mail shrinks but stays inside its box.
- [ ] An `Others` classification ticks "Others" **and** writes the specification on page 2.
- [ ] The generated PDF opens on both pages, prints at 100% on Letter, and each answer sits inside its printed box.
- [ ] The same bytes are produced by the e-mail path and the download path for one applicant.
- [ ] Missing optional data (middle name, scholarship, suffix) leaves the box empty.

---

## 12. How to re-verify or re-measure the boxes

The tables were validated against the template itself, without rendering:

1. **Bounds** — all 25 rects fall inside 215.9 × 279.4 mm; the tall 17.53 mm
   address boxes and the 192 mm full-width lines are the widest/tallest.
2. **Against the artwork** — the template carries an OCR text layer. Its raw
   coordinates are in *form space*; convert them to page space with the page's
   matrix first:

   ```
   page_x_pt = a * form_x + c * form_y + e
   page_y_pt = b * form_x + d * form_y + f

   page 1: a = d = 0.99952,  e = 12.4809,  f = -22.52502
   page 2: a = d = 0.99415,  e = 11.50406, f = -8.61371
   mm_from_top = (792 - page_y_pt) / 2.8346
   ```

3. **Result** — with the matrix applied, every one of the 58 tick anchors lands
   on its printed square (median distance 1.8 mm, max 3.5 mm from the square's
   OCR glyph, with a uniform ≈ (−1.4, +1.0) mm offset that is simply the glyph
   origin versus the square centre), and each text rect sits on its printed box,
   with the printed caption at the box's lower edge where the form prints
   captions beneath the writing space.

**To re-measure after a template change:** render both pages at a known DPI,
overlay the tables as crosshairs, and adjust one anchor pair (one text box, one
checkbox) rather than the whole table — the layout is regular but not evenly
spaced (§6 note).

**Quick visual smoke test without a renderer:** label each box with its key
(`page.drawText(key, …)` at the centre of every rect) and tick every anchor in a
distinct colour. One glance at the output shows any box in the wrong place. That
is exactly how the tables in §5–§6 were sanity-checked here.

---

## 13. Appendix — copy-paste tables

Millimetres, page 0-based, identical to §5–§6.

```ts
const TEXT_BOXES = [
  { key: "entryDate", page: 0, x: 164, y: 67.82, w: 38.52, h: 6.01, size: 9, maxLines: 1, clear: true },
  { key: "lastName", page: 0, x: 44.11, y: 83.74, w: 64.69, h: 10.16, size: 8.5, maxLines: 1 },
  { key: "firstName", page: 0, x: 111.59, y: 83.57, w: 59.86, h: 10.16, size: 8.5, maxLines: 1 },
  { key: "middleName", page: 0, x: 173.31, y: 83.48, w: 30.4, h: 6.01, size: 8.5, maxLines: 1 },
  { key: "street", page: 0, x: 44.2, y: 94.23, w: 64.69, h: 17.53, size: 8, maxLines: 3, align: "left", valign: "top" },
  { key: "barangay", page: 0, x: 111.76, y: 93.98, w: 59.77, h: 17.53, size: 8, maxLines: 3, align: "left", valign: "top" },
  { key: "district", page: 0, x: 173.4, y: 93.9, w: 30.4, h: 17.53, size: 8, maxLines: 3, align: "left", valign: "top" },
  { key: "city", page: 0, x: 44.2, y: 116.08, w: 64.69, h: 6.43, size: 8.5, maxLines: 1 },
  { key: "province", page: 0, x: 111.76, y: 115.91, w: 59.86, h: 6.43, size: 8.5, maxLines: 1 },
  { key: "region", page: 0, x: 173.4, y: 115.82, w: 30.48, h: 6.52, size: 8.5, maxLines: 1 },
  { key: "emailAccount", page: 0, x: 44.28, y: 126.49, w: 64.69, h: 6.27, size: 8, maxLines: 1, preserveCase: true },
  { key: "contactNo", page: 0, x: 111.84, y: 126.32, w: 59.77, h: 10.58, size: 8.5, maxLines: 1 },
  { key: "nationality", page: 0, x: 173.48, y: 126.24, w: 30.4, h: 10.67, size: 8.5, maxLines: 1 },
  { key: "birthMonth", page: 0, x: 39.79, y: 185.25, w: 42.08, h: 6.69, size: 8.5, maxLines: 1 },
  { key: "birthDay", page: 0, x: 87.21, y: 185.17, w: 37.08, h: 6.69, size: 8.5, maxLines: 1 },
  { key: "birthYear", page: 0, x: 129.62, y: 185.08, w: 37.08, h: 6.69, size: 8.5, maxLines: 1 },
  { key: "age", page: 0, x: 172.04, y: 185.08, w: 31.92, h: 6.69, size: 8.5, maxLines: 1 },
  { key: "birthCity", page: 0, x: 39.88, y: 200.74, w: 63.58, h: 6.6, size: 8.5, maxLines: 1 },
  { key: "birthProvince", page: 0, x: 107.53, y: 200.66, w: 55.71, h: 6.52, size: 8.5, maxLines: 1 },
  { key: "birthRegion", page: 0, x: 166.88, y: 200.66, w: 37.25, h: 6.52, size: 8.5, maxLines: 1 },
  { key: "parentName", page: 0, x: 47.5, y: 256.03, w: 64.43, h: 9.82, size: 8, maxLines: 2, align: "left" },
  { key: "parentAddress", page: 0, x: 112.35, y: 255.95, w: 91.95, h: 9.82, size: 7.5, maxLines: 2, align: "left" },
  { key: "course", page: 1, x: 12, y: 111.25, w: 192, h: 7.54, size: 10, maxLines: 1, align: "left" },
  { key: "scholarship", page: 1, x: 12, y: 124.54, w: 192, h: 7.7, size: 9.5, maxLines: 1, align: "left" },
  { key: "classificationOthers", page: 1, x: 157.5, y: 61.3, w: 38, h: 3.9, size: 7, maxLines: 1, align: "left" },
];

const TICKS = [
  { key: "sex", value: "Male", page: 0, cx: 17.65, cy: 157.72 },
  { key: "sex", value: "Female", page: 0, cx: 17.7, cy: 161.85 },
  { key: "civilStatus", value: "Single", page: 0, cx: 50.63, cy: 157.67 },
  { key: "civilStatus", value: "Married", page: 0, cx: 50.67, cy: 161.8 },
  { key: "civilStatus", value: "Separated/Divorced/Annulled", page: 0, cx: 50.67, cy: 165.92 },
  { key: "civilStatus", value: "Widow/er", page: 0, cx: 50.72, cy: 169.98 },
  { key: "civilStatus", value: "Common Law/Live-in", page: 0, cx: 50.72, cy: 174.1 },
  { key: "employmentStatus", value: "Wage-Employed", page: 0, cx: 100.25, cy: 161.67 },
  { key: "employmentStatus", value: "Underemployed", page: 0, cx: 100.25, cy: 165.85 },
  { key: "employmentStatus", value: "Self-Employed", page: 0, cx: 100.25, cy: 178.1 },
  { key: "employmentStatus", value: "Unemployed", page: 0, cx: 100.25, cy: 181.79 },
  { key: "employmentType", value: "None", page: 0, cx: 145.03, cy: 161.6 },
  { key: "employmentType", value: "Regular", page: 0, cx: 169.93, cy: 161.6 },
  { key: "employmentType", value: "Casual", page: 0, cx: 145.03, cy: 165.8 },
  { key: "employmentType", value: "Job Order", page: 0, cx: 169.93, cy: 165.8 },
  { key: "employmentType", value: "Probationary", page: 0, cx: 145.03, cy: 169.85 },
  { key: "employmentType", value: "Permanent", page: 0, cx: 169.93, cy: 169.85 },
  { key: "employmentType", value: "Contractual", page: 0, cx: 145.03, cy: 173.98 },
  { key: "employmentType", value: "Temporary", page: 0, cx: 169.93, cy: 173.98 },
  { key: "educationalAttainment", value: "No Grade Completed", page: 0, cx: 15.32, cy: 222.53 },
  { key: "educationalAttainment", value: "Elementary Undergraduate", page: 0, cx: 15.32, cy: 229.39 },
  { key: "educationalAttainment", value: "Elementary Graduate", page: 0, cx: 15.32, cy: 234.66 },
  { key: "educationalAttainment", value: "High School Undergraduate", page: 0, cx: 15.41, cy: 241.57 },
  { key: "educationalAttainment", value: "High School Graduate", page: 0, cx: 15.41, cy: 248.49 },
  { key: "educationalAttainment", value: "Junior High (K-12)", page: 0, cx: 67.78, cy: 222.41 },
  { key: "educationalAttainment", value: "Senior High (K-12)", page: 0, cx: 67.78, cy: 229.27 },
  { key: "educationalAttainment", value: "Post-Secondary Non-Tertiary/Technical Vocational Course Undergraduate", page: 0, cx: 67.78, cy: 234.52 },
  { key: "educationalAttainment", value: "Post-Secondary Non-Tertiary/Technical Vocational Course Graduate", page: 0, cx: 67.78, cy: 241.45 },
  { key: "educationalAttainment", value: "College Undergraduate", page: 0, cx: 145.16, cy: 222.34 },
  { key: "educationalAttainment", value: "College Graduate", page: 0, cx: 145.2, cy: 229.2 },
  { key: "educationalAttainment", value: "Masteral", page: 0, cx: 145.16, cy: 234.52 },
  { key: "educationalAttainment", value: "Doctorate", page: 0, cx: 145.2, cy: 241.45 },
  { key: "classification", value: "4Ps Beneficiary", page: 1, cx: 14.52, cy: 17.35 },
  { key: "classification", value: "Displaced Workers", page: 1, cx: 14.52, cy: 24.17 },
  { key: "classification", value: "Family Members of AFP and PNP Wounded-in-Action", page: 1, cx: 14.52, cy: 30.34 },
  { key: "classification", value: "Industry Workers", page: 1, cx: 14.52, cy: 38.06 },
  { key: "classification", value: "Out-of-School-Youth", page: 1, cx: 14.52, cy: 44.3 },
  { key: "classification", value: "Rebel Returnees/Decommissioned Combatants", page: 1, cx: 14.52, cy: 50.17 },
  { key: "classification", value: "TESDA Alumni", page: 1, cx: 14.52, cy: 58.19 },
  { key: "classification", value: "Victim of Natural Disasters and Calamities", page: 1, cx: 14.52, cy: 65.06 },
  { key: "classification", value: "Agrarian Reform Beneficiary", page: 1, cx: 77.13, cy: 17.28 },
  { key: "classification", value: "Drug Dependents/Surrenderees/Surrenderers", page: 1, cx: 77.13, cy: 22.45 },
  { key: "classification", value: "Farmers and Fishermen", page: 1, cx: 77.13, cy: 31.92 },
  { key: "classification", value: "Inmates and Detainees", page: 1, cx: 77.13, cy: 37.99 },
  { key: "classification", value: "Overseas Filipino Workers (OFW) Dependent", page: 1, cx: 77.13, cy: 42.6 },
  { key: "classification", value: "Returning/Repatriated Overseas Filipino Workers (OFW)", page: 1, cx: 77.13, cy: 50.1 },
  { key: "classification", value: "TVET Trainers", page: 1, cx: 77.13, cy: 58.19 },
  { key: "classification", value: "Wounded-in-Action AFP & PNP Personnel", page: 1, cx: 77.13, cy: 65.01 },
  { key: "classification", value: "Balik Probinsya", page: 1, cx: 141.86, cy: 17.35 },
  { key: "classification", value: "Family Members of AFP and PNP Killed-in-Action", page: 1, cx: 141.86, cy: 22.45 },
  { key: "classification", value: "Indigenous People & Cultural Communities", page: 1, cx: 141.86, cy: 31.92 },
  { key: "classification", value: "MILF Beneficiary", page: 1, cx: 141.86, cy: 37.99 },
  { key: "classification", value: "RCEF-RESP", page: 1, cx: 141.86, cy: 44.23 },
  { key: "classification", value: "Student", page: 1, cx: 141.86, cy: 51.75 },
  { key: "classification", value: "Uniformed Personnel", page: 1, cx: 141.86, cy: 58.19 },
  { key: "classification", value: "Others", page: 1, cx: 141.86, cy: 63.36 },
  { key: "consentAgree", value: "Agree", page: 1, cx: 74.8, cy: 158.67 },
  { key: "consentAgree", value: "Disagree", page: 1, cx: 112.71, cy: 158.67 },
];
```
