import { NextResponse } from "next/server";
import { PROGRAM_SLOT_LIMIT } from "@/lib/programs";
import { getProgramSlots } from "@/lib/slots";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/pre-registration/slots
 *
 * Returns how many slots each program has taken and how many are left.
 * Archived applications do not hold a slot.
 */
export async function GET() {
  const programs = await getProgramSlots();

  if (!programs) {
    return NextResponse.json(
      { error: "Could not load slot availability right now." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { limit: PROGRAM_SLOT_LIMIT, programs },
    { headers: { "Cache-Control": "no-store" } }
  );
}
