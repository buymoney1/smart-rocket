import { prisma } from "@/lib/prisma";

/**
 * Reference orientation comparison.
 *
 * The current TTSWING-main dataset contains NO ground-truth racket orientation
 * (no roll/pitch/yaw, no quaternions) — only per-swing magnitude aggregates. This
 * module is the extension point: once a labelled orientation dataset is imported
 * into the `ReferenceOrientation` collection (per stroke type + motion phase), the
 * platform can produce real angle comparisons. Until then it returns
 * `REFERENCE_UNAVAILABLE` and NEVER fabricates reference angles.
 */

export type OrientationReferenceStatus = "VALID" | "REFERENCE_UNAVAILABLE" | "INSUFFICIENT_DATA";

export interface OrientationReferenceComparison {
  status: OrientationReferenceStatus;
  strokeType: string | null;
  phase: string | null;
  playerRollDeg: number | null;
  playerPitchDeg: number | null;
  refRollDeg: number | null;
  refPitchDeg: number | null;
  rollToleranceDeg: number | null;
  pitchToleranceDeg: number | null;
  rollDiffDeg: number | null;
  pitchDiffDeg: number | null;
  withinTolerance: boolean | null;
  source: string | null;
  note: string;
}

/**
 * Compare a player's mean racket angle for a given stroke type + phase against the
 * reference. `strokeType` must be a KNOWN type; if it is null/unknown we refuse to
 * make a type-specific claim.
 */
export async function compareOrientationToReference(input: {
  strokeType: string | null;
  phase: string;
  playerRollDeg: number | null;
  playerPitchDeg: number | null;
}): Promise<OrientationReferenceComparison> {
  const base: OrientationReferenceComparison = {
    status: "REFERENCE_UNAVAILABLE",
    strokeType: input.strokeType,
    phase: input.phase,
    playerRollDeg: input.playerRollDeg,
    playerPitchDeg: input.playerPitchDeg,
    refRollDeg: null,
    refPitchDeg: null,
    rollToleranceDeg: null,
    pitchToleranceDeg: null,
    rollDiffDeg: null,
    pitchDiffDeg: null,
    withinTolerance: null,
    source: null,
    note: "داده مرجع زاویه برای این نوع ضربه و مرحله در دسترس نیست؛ مقایسه زاویه انجام نمی‌شود.",
  };

  if (!input.strokeType) {
    return { ...base, status: "REFERENCE_UNAVAILABLE", note: "نوع ضربه مشخص نیست؛ توصیه وابسته به نوع ضربه ارائه نمی‌شود." };
  }

  if (input.playerRollDeg === null || input.playerPitchDeg === null) {
    return { ...base, status: "INSUFFICIENT_DATA", note: "زاویه معتبری از داده بازیکن استخراج نشد." };
  }

  const ref = await prisma.referenceOrientation.findFirst({
    where: { strokeType: input.strokeType, phase: input.phase },
  });
  if (!ref) return base;

  const rollDiff = round(input.playerRollDeg - ref.rollMeanDeg, 1);
  const pitchDiff = round(input.playerPitchDeg - ref.pitchMeanDeg, 1);
  const within =
    Math.abs(rollDiff) <= ref.rollToleranceDeg && Math.abs(pitchDiff) <= ref.pitchToleranceDeg;

  return {
    status: "VALID",
    strokeType: input.strokeType,
    phase: input.phase,
    playerRollDeg: input.playerRollDeg,
    playerPitchDeg: input.playerPitchDeg,
    refRollDeg: ref.rollMeanDeg,
    refPitchDeg: ref.pitchMeanDeg,
    rollToleranceDeg: ref.rollToleranceDeg,
    pitchToleranceDeg: ref.pitchToleranceDeg,
    rollDiffDeg: rollDiff,
    pitchDiffDeg: pitchDiff,
    withinTolerance: within,
    source: ref.source,
    note: within
      ? "زاویه راکت شما در محدوده قابل قبول مرجع قرار دارد."
      : "زاویه راکت شما خارج از محدوده قابل قبول مرجع است؛ پیشنهاد اصلاح را ببینید.",
  };
}

function round(v: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
