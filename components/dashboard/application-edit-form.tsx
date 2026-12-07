"use client";

import { useState } from "react";
import { programs } from "@/lib/programs";
import { cn } from "@/lib/utils";
import {
  CIVIL_STATUS_OPTIONS,
  CLASSIFICATION_OPTIONS,
  EDUCATIONAL_ATTAINMENT_OPTIONS,
  EMPLOYMENT_STATUS_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  SCHOLARSHIP_OPTIONS,
  SEX_OPTIONS,
} from "@/lib/validation";
import type { DashboardSubmission } from "@/lib/dashboard";

type FieldType = "text" | "email" | "tel" | "number" | "select";

type Field = {
  key: string;
  label: string;
  type?: FieldType;
  options?: readonly string[];
  required?: boolean;
  min?: number;
  max?: number;
  wide?: boolean;
};

const TEXT_KEYS = [
  "firstName",
  "middleName",
  "lastName",
  "suffix",
  "email",
  "mobile",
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
  "scholarshipPackage",
  "region",
  "province",
  "municipality",
  "district",
  "barangay",
  "address",
  "isCurrentlyEnrolled",
  "currentSchool",
  "currentGradeLevel",
  "currentProgram",
  "highestAttainment",
] as const;

const NUMBER_KEYS = ["birthMonth", "birthDay", "birthYear", "age"] as const;

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "I. Personal Information",
    fields: [
      { key: "firstName", label: "First name", required: true },
      { key: "middleName", label: "Middle name" },
      { key: "lastName", label: "Last name", required: true },
      { key: "suffix", label: "Suffix" },
      { key: "email", label: "Email", type: "email", required: true },
      { key: "mobile", label: "Contact number", type: "tel", required: true },
      { key: "sex", label: "Sex", type: "select", options: SEX_OPTIONS },
      {
        key: "civilStatus",
        label: "Civil status",
        type: "select",
        options: CIVIL_STATUS_OPTIONS,
      },
      { key: "nationality", label: "Nationality" },
      {
        key: "employmentStatus",
        label: "Employment status",
        type: "select",
        options: EMPLOYMENT_STATUS_OPTIONS,
      },
      {
        key: "employmentType",
        label: "Employment type",
        type: "select",
        options: EMPLOYMENT_TYPE_OPTIONS,
      },
      { key: "age", label: "Age", type: "number", min: 0, max: 120 },
      { key: "birthMonth", label: "Birth month", type: "number", min: 1, max: 12 },
      { key: "birthDay", label: "Birth day", type: "number", min: 1, max: 31 },
      {
        key: "birthYear",
        label: "Birth year",
        type: "number",
        min: 1900,
        max: new Date().getFullYear(),
      },
    ],
  },
  {
    title: "II. Complete Address",
    fields: [
      { key: "region", label: "Region" },
      { key: "province", label: "Province" },
      { key: "municipality", label: "City / Municipality" },
      { key: "district", label: "District" },
      { key: "barangay", label: "Barangay" },
      { key: "address", label: "Number / Street / Sitio", wide: true },
    ],
  },
  {
    title: "III. Educational Background",
    fields: [
      {
        key: "isCurrentlyEnrolled",
        label: "Currently enrolled",
        type: "select",
        options: ["YES", "NO"],
      },
      { key: "currentSchool", label: "Current school" },
      { key: "currentGradeLevel", label: "Current grade / year" },
      { key: "currentProgram", label: "Current track / program" },
      {
        key: "educationalAttainment",
        label: "Highest educational attainment",
        type: "select",
        options: EDUCATIONAL_ATTAINMENT_OPTIONS,
      },
      {
        key: "highestAttainment",
        label: "Highest attainment (legacy)",
        type: "select",
        options: [
          "Elementary",
          "Junior High School",
          "Senior High School",
          "College",
          "Other",
        ],
      },
    ],
  },
  {
    title: "IV. Birthplace, Guardian & Scholarship",
    fields: [
      { key: "birthCity", label: "Birthplace city / municipality" },
      { key: "birthProvince", label: "Birthplace province" },
      { key: "birthRegion", label: "Birthplace region" },
      { key: "parentName", label: "Parent / Guardian" },
      { key: "parentAddress", label: "Parent / Guardian address", wide: true },
      {
        key: "scholarshipPackage",
        label: "Scholarship package",
        type: "select",
        options: SCHOLARSHIP_OPTIONS,
      },
    ],
  },
];

function initialValues(item: DashboardSubmission): Record<string, string> {
  const values: Record<string, string> = { program: item.program };

  for (const key of TEXT_KEYS) {
    const value = (item as unknown as Record<string, unknown>)[key];
    values[key] = value == null ? "" : String(value);
  }

  for (const key of NUMBER_KEYS) {
    const value = (item as unknown as Record<string, unknown>)[key];
    values[key] = value == null ? "" : String(value);
  }

  return values;
}

const INPUT_CLASS =
  "mt-1 w-full rounded-xl border border-km-charcoal/15 bg-white px-3 py-2 text-sm text-km-charcoal outline-none transition-all placeholder:text-km-charcoal/30 focus:border-km-orange/60 focus:ring-4 focus:ring-km-orange/10";

export function ApplicationEditForm({
  item,
  saving,
  onCancel,
  onSave,
}: {
  item: DashboardSubmission;
  saving: boolean;
  onCancel: () => void;
  onSave: (fields: Record<string, unknown>) => Promise<boolean>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    initialValues(item)
  );
  const [classification, setClassification] = useState<string[]>(
    item.classification ? [...item.classification] : []
  );
  const [classificationOthers, setClassificationOthers] = useState(
    item.classificationOthers ?? ""
  );
  const [error, setError] = useState<string | null>(null);

  function set(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function toggleClassification(option: string) {
    setClassification((current) =>
      current.includes(option)
        ? current.filter((entry) => entry !== option)
        : [...current, option]
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    for (const key of ["firstName", "lastName", "email", "mobile"]) {
      if (!values[key]?.trim()) {
        setError(`${
          key.charAt(0).toUpperCase() + key.slice(1)
        } cannot be empty.`);
        return;
      }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      setError("Please provide a valid email address.");
      return;
    }

    const fields: Record<string, unknown> = { program: values.program };

    for (const key of TEXT_KEYS) {
      fields[key] = values[key]?.trim() ? values[key].trim() : null;
    }

    for (const key of NUMBER_KEYS) {
      const raw = values[key]?.trim();
      fields[key] = raw ? Number(raw) : null;
    }

    fields.classification = classification;
    fields.classificationOthers = classificationOthers.trim() || null;

    const ok = await onSave(fields);
    if (!ok) {
      setError("Could not save the changes. Please try again.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      <p className="rounded-2xl border border-km-orange/25 bg-km-orange/[0.06] px-4 py-3 text-[11px] leading-relaxed text-km-charcoal/70">
        Update any detail below and save. Changes apply to this application
        record, its exports and the generated registration form.
      </p>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      {GROUPS.map((group) => (
        <section
          key={group.title}
          className="rounded-2xl border border-white bg-white/50 p-4 shadow-[0_1px_3px_rgba(37,37,37,0.05)]"
        >
          <h4 className="font-brand text-sm font-bold uppercase tracking-[0.1em] text-km-charcoal/70 sm:text-[15px]">
            {group.title}
          </h4>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {group.fields.map((field) => (
              <label
                key={field.key}
                className={cn("block", field.wide && "sm:col-span-2")}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-km-charcoal/50">
                  {field.label}
                  {field.required && <span className="text-red-500"> *</span>}
                </span>

                {field.type === "select" ? (
                  <select
                    value={values[field.key] ?? ""}
                    onChange={(event) => set(field.key, event.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="">— Not set —</option>
                    {field.options?.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={field.type ?? "text"}
                    value={values[field.key] ?? ""}
                    onChange={(event) => set(field.key, event.target.value)}
                    min={field.min}
                    max={field.max}
                    className={INPUT_CLASS}
                  />
                )}
              </label>
            ))}
          </div>

          {group.title.startsWith("IV.") && (
            <>
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.06em] text-km-charcoal/50">
                Classification
              </p>
              <div className="mt-2 grid max-h-48 gap-1.5 overflow-y-auto rounded-xl border border-km-charcoal/10 bg-white p-3 sm:grid-cols-2">
                {CLASSIFICATION_OPTIONS.map((option) => (
                  <label
                    key={option}
                    className="flex items-start gap-2 text-[11px] leading-snug text-km-charcoal/75"
                  >
                    <input
                      type="checkbox"
                      checked={classification.includes(option)}
                      onChange={() => toggleClassification(option)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-km-charcoal/30 text-km-orange focus:ring-km-orange/30"
                    />
                    {option}
                  </label>
                ))}
              </div>

              {classification.includes("Others") && (
                <label className="mt-3 block">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-km-charcoal/50">
                    Others (specify)
                  </span>
                  <input
                    type="text"
                    value={classificationOthers}
                    onChange={(event) => setClassificationOthers(event.target.value)}
                    className={INPUT_CLASS}
                  />
                </label>
              )}
            </>
          )}
        </section>
      ))}

      <section className="rounded-2xl border border-white bg-gradient-to-br from-km-orange/5 to-km-warm-white/60 p-4 shadow-[0_1px_3px_rgba(37,37,37,0.05)]">
        <h4 className="font-brand text-sm font-bold uppercase tracking-[0.1em] text-km-charcoal/70 sm:text-[15px]">
          V. Program Applied
        </h4>
        <label className="mt-3 block">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-km-charcoal/50">
            Program
          </span>
          <select
            value={values.program ?? ""}
            onChange={(event) => set("program", event.target.value)}
            className={INPUT_CLASS}
          >
            {programs.map((program) => (
              <option key={program.slug} value={program.slug}>
                {program.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <div className="sticky bottom-0 flex items-center justify-end gap-2.5 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 backdrop-blur-xl">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-full border border-km-charcoal/15 bg-white px-5 py-2 text-xs font-semibold text-km-charcoal/70 transition-colors hover:border-km-charcoal/30 hover:text-km-charcoal disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-full bg-km-orange px-5 py-2 text-xs font-semibold text-white shadow-[0_10px_24px_-12px_rgba(234,88,12,0.9)] transition-colors hover:bg-km-orange/90 disabled:cursor-wait disabled:opacity-60"
        >
          {saving && (
            <svg className="h-3 w-3 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
          )}
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
