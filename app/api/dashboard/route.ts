import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database";
import { sendApplicationConfirmedEmail } from "@/lib/email";
import { PROGRAM_SLUGS } from "@/lib/programs";
import type { DashboardSubmission } from "@/lib/dashboard";

const NO_STORE = { "Cache-Control": "private, no-store" };

const STATUS_VALUES: DashboardSubmission["status"][] = [
  "PENDING",
  "CONTACTED",
  "ENROLLED",
  "ARCHIVED",
];

/** Optional free-text columns an admin may edit on an application. */
const TEXT_FIELDS = [
  "middleName",
  "suffix",
  "sex",
  "civilStatus",
  "nationality",
  "employmentStatus",
  "employmentType",
  "birthCity",
  "birthProvince",
  "birthRegion",
  "educationalAttainment",
  "parentName",
  "parentAddress",
  "classificationOthers",
  "scholarshipPackage",
  "region",
  "regionCode",
  "province",
  "provinceCode",
  "municipality",
  "cityCode",
  "district",
  "barangay",
  "barangayCode",
  "address",
  "sitio",
  "isCurrentlyEnrolled",
  "currentSchool",
  "currentGradeLevel",
  "currentProgram",
  "highestAttainment",
] as const;

/** Required text columns — these may be changed but never blanked. */
const REQUIRED_TEXT_FIELDS = ["firstName", "lastName", "email", "mobile"] as const;

const NUMBER_FIELDS = ["birthMonth", "birthDay", "birthYear", "age"] as const;

const NUMBER_BOUNDS: Record<(typeof NUMBER_FIELDS)[number], [number, number]> = {
  birthMonth: [1, 12],
  birthDay: [1, 31],
  birthYear: [1900, new Date().getFullYear()],
  age: [0, 120],
};

type SubmissionFields = Record<string, string | number | string[] | null>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate and normalize the editable fields sent by the dashboard. */
function parseFields(
  raw: Record<string, unknown>
): { data: SubmissionFields } | { error: string } {
  const data: SubmissionFields = {};

  for (const key of REQUIRED_TEXT_FIELDS) {
    if (!(key in raw)) continue;
    const value = typeof raw[key] === "string" ? raw[key].trim() : "";
    if (!value) {
      return { error: `${key} cannot be empty.` };
    }
    if (key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return { error: "Please provide a valid email address." };
    }
    data[key] = value;
  }

  for (const key of TEXT_FIELDS) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null || value === undefined) {
      data[key] = null;
      continue;
    }
    if (typeof value !== "string") {
      return { error: `${key} must be text.` };
    }
    const trimmed = value.trim();
    data[key] = trimmed === "" ? null : trimmed;
  }

  for (const key of NUMBER_FIELDS) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null || value === undefined || value === "") {
      data[key] = null;
      continue;
    }
    const parsed = typeof value === "number" ? value : Number(value);
    const [min, max] = NUMBER_BOUNDS[key];
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      return { error: `${key} must be a whole number between ${min} and ${max}.` };
    }
    data[key] = parsed;
  }

  if ("program" in raw) {
    const value = typeof raw.program === "string" ? raw.program.trim() : "";
    if (!(PROGRAM_SLUGS as readonly string[]).includes(value)) {
      return { error: "Please choose a valid program." };
    }
    data.program = value;
  }

  if ("classification" in raw) {
    const value = raw.classification;
    if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
      return { error: "classification must be a list of options." };
    }
    data.classification = value
      .map((entry) => String(entry).trim())
      .filter(Boolean)
      .slice(0, 40);
  }

  if (Object.keys(data).length === 0) {
    return { error: "No editable fields were provided." };
  }

  return { data };
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!isPlainObject(body) || typeof body.id !== "string" || !body.id) {
      return NextResponse.json(
        { error: "Submission ID is required." },
        { status: 400, headers: NO_STORE }
      );
    }

    const id = body.id;
    const hasStatus = body.status !== undefined && body.status !== null;
    const hasFields = body.fields !== undefined && body.fields !== null;

    if (!hasStatus && !hasFields) {
      return NextResponse.json(
        { error: "Provide a new status or the application details to update." },
        { status: 400, headers: NO_STORE }
      );
    }

    if (hasStatus && !STATUS_VALUES.includes(body.status as DashboardSubmission["status"])) {
      return NextResponse.json(
        { error: `Unknown status "${String(body.status)}".` },
        { status: 400, headers: NO_STORE }
      );
    }

    let fieldData: SubmissionFields = {};
    if (hasFields) {
      if (!isPlainObject(body.fields)) {
        return NextResponse.json(
          { error: "fields must be an object of application details." },
          { status: 400, headers: NO_STORE }
        );
      }
      const parsed = parseFields(body.fields);
      if ("error" in parsed) {
        return NextResponse.json(
          { error: parsed.error },
          { status: 400, headers: NO_STORE }
        );
      }
      fieldData = parsed.data;
    }

    const existing = await prisma.preRegistration.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Submission not found." },
        { status: 404, headers: NO_STORE }
      );
    }

    const data: Prisma.PreRegistrationUpdateInput = {
      ...(fieldData as Prisma.PreRegistrationUpdateInput),
      ...(hasStatus
        ? { status: body.status as DashboardSubmission["status"] }
        : {}),
    };

    const updated = await prisma.preRegistration.update({ where: { id }, data });

    // Confirmation email fires only on the transition into ENROLLED, so
    // re-saving an already-enrolled application does not send it again.
    let confirmationEmailSent: boolean | null = null;
    if (updated.status === "ENROLLED" && existing.status !== "ENROLLED") {
      confirmationEmailSent = await sendApplicationConfirmedEmail({
        firstName: updated.firstName,
        lastName: updated.lastName,
        email: updated.email,
        referenceNumber: updated.referenceNumber,
        program: updated.program,
      });
    }

    return NextResponse.json(
      { success: true, submission: updated, confirmationEmailSent },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error("[dashboard-api] Error updating submission:", err);
    return NextResponse.json(
      { error: "Failed to update submission in database." },
      { status: 500, headers: NO_STORE }
    );
  }
}
