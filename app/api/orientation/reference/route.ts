import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { compareOrientationToReference } from "@/lib/benchmark/orientation-reference";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const strokeType = typeof body?.strokeType === "string" ? body.strokeType : null;
  const phase = typeof body?.phase === "string" ? body.phase : "ACCELERATION";
  const playerRollDeg = typeof body?.playerRollDeg === "number" ? body.playerRollDeg : null;
  const playerPitchDeg = typeof body?.playerPitchDeg === "number" ? body.playerPitchDeg : null;

  const comparison = await compareOrientationToReference({
    strokeType,
    phase,
    playerRollDeg,
    playerPitchDeg,
  });

  return NextResponse.json({ comparison });
}
