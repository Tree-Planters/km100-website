import { prisma } from "@/lib/database";
import {
  PROGRAM_SLOT_LIMIT,
  PROGRAM_SLUGS,
  type ProgramSlotUsage,
} from "@/lib/programs";

/**
 * Slots taken and left for every program.
 * Archived applications do not hold a slot.
 * Returns null when the database cannot be reached, so callers can hide the
 * slot badges instead of showing wrong numbers.
 */
export async function getProgramSlots(): Promise<Record<
  string,
  ProgramSlotUsage
> | null> {
  try {
    const grouped = await prisma.preRegistration.groupBy({
      by: ["program"],
      where: { status: { not: "ARCHIVED" } },
      _count: { _all: true },
    });

    const takenByProgram = new Map(
      grouped.map((row) => [row.program, row._count._all])
    );

    const slots: Record<string, ProgramSlotUsage> = {};
    for (const slug of PROGRAM_SLUGS) {
      const taken = takenByProgram.get(slug) ?? 0;
      slots[slug] = {
        taken,
        remaining: Math.max(0, PROGRAM_SLOT_LIMIT - taken),
      };
    }

    return slots;
  } catch (error) {
    console.error("[slots] could not load slot availability", error);
    return null;
  }
}
