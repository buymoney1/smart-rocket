import { eulerToQuaternion } from "@/lib/sensor/orientation3d";
import { STROKE_LABELS_FA, type StrokeType } from "./types";

/**
 * Technique reference ("ideal racket") model.
 *
 * SCIENTIFIC HONESTY
 * ------------------
 * The TTSWING-main reference dataset contains NO measured racket orientation
 * (no roll/pitch/yaw, no quaternions) for any player or stroke type. Therefore
 * this module does NOT invent "measured reference angles". Instead it encodes
 * COACHING-STANDARD technique targets for each stroke type: the blade-face
 * orientation ranges that established table-tennis coaching principles teach for
 * that stroke at the impact phase, plus a target band for net horizontal swing
 * rotation.
 *
 * These are expert/standards-based targets, so they are labelled
 * `source: "coaching_standard"` and always carry caveats:
 *  - the exact SIGN of roll/pitch depends on how the IMU is mechanically mounted
 *    on the racket and must be validated with the physical hardware (a fixed
 *    mounting offset can be calibrated later);
 *  - absolute Yaw is NOT observable with a 6-axis IMU, so only the NET horizontal
 *    rotation magnitude is compared (never an absolute heading);
 *  - targets are per stroke type AND impact phase, with tolerances — never a
 *    single fixed random number.
 *
 * When the stroke type is unknown, no reference is offered (`available: false`).
 */
export interface AngleTarget {
  /** preferred angle, degrees */
  target: number;
  /** acceptable deviation either side, degrees */
  tolerance: number;
  min: number;
  max: number;
}

export interface TechniqueReference {
  strokeType: StrokeType;
  labelFa: string;
  /** false when guidance is too weak / type unknown */
  available: boolean;
  roll: AngleTarget | null;
  pitch: AngleTarget | null;
  /** target net horizontal rotation magnitude over the stroke, degrees */
  netYawMagnitude: { min: number; max: number; preferred: number } | null;
  /** why these targets make sense for this stroke */
  rationale: string;
  source: "coaching_standard";
  /** 0..1: how well-established the coaching guidance is for this stroke type */
  confidence: number;
  caveats: string[];
}

const GLOBAL_CAVEATS = [
  "این اهداف بر پایه اصول مربیگری تنیس روی میز تعریف شده‌اند، نه داده اندازه‌گیری‌شدهٔ بازیکنان.",
  "علامت دقیق Pitch/Roll به نحوهٔ نصب سنسور روی راکت بستگی دارد و باید با سخت‌افزار واقعی اعتبارسنجی شود.",
  "Yaw مطلق با IMU شش‌محوره قابل اندازه‌گیری نیست؛ فقط مقدار چرخش خالص افقی (نسبی) مقایسه می‌شود.",
];

function t(target: number, tolerance: number): AngleTarget {
  return { target, tolerance, min: round(target - tolerance), max: round(target + tolerance) };
}

type TargetSpec = {
  roll: AngleTarget | null;
  pitch: AngleTarget | null;
  netYawMagnitude: { min: number; max: number; preferred: number } | null;
  rationale: string;
  confidence: number;
};

// Blade-orientation coaching targets per stroke type.
// Convention used here (documented, mounting-dependent): negative pitch = blade
// closed (top edge forward, for topspin); positive pitch = blade open (for
// push/chop); roll is the sideways blade tilt toward the playing side.
const SPECS: Record<Exclude<StrokeType, "unknown">, TargetSpec> = {
  forehand_drive: {
    roll: t(10, 15),
    pitch: t(-10, 12),
    netYawMagnitude: { min: 30, max: 90, preferred: 60 },
    rationale: "درایو فورهند با صفحهٔ کمی بسته و چرخش افقی روان برای انتقال سرعت اجرا می‌شود.",
    confidence: 0.65,
  },
  backhand_drive: {
    roll: t(-10, 15),
    pitch: t(-8, 12),
    netYawMagnitude: { min: 25, max: 80, preferred: 50 },
    rationale: "درایو بک‌هند با صفحهٔ کمی بسته و حرکت افقی کوتاه‌تر از فورهند اجرا می‌شود.",
    confidence: 0.62,
  },
  forehand_loop: {
    roll: t(15, 15),
    pitch: t(-25, 12),
    netYawMagnitude: { min: 25, max: 70, preferred: 45 },
    rationale: "لوپ فورهند با صفحهٔ بسته (برای تولید تاپ‌اسپین) و حرکت رو به بالا اجرا می‌شود.",
    confidence: 0.68,
  },
  backhand_loop: {
    roll: t(-15, 15),
    pitch: t(-22, 12),
    netYawMagnitude: { min: 20, max: 60, preferred: 40 },
    rationale: "لوپ بک‌هند با صفحهٔ بسته و حرکت رو به بالای کوتاه‌تر اجرا می‌شود.",
    confidence: 0.63,
  },
  forehand_topspin: {
    roll: t(12, 15),
    pitch: t(-20, 12),
    netYawMagnitude: { min: 25, max: 75, preferred: 50 },
    rationale: "تاپ‌اسپین فورهند با صفحهٔ بسته و حرکت رو به بالا برای ایجاد چرخش اجرا می‌شود.",
    confidence: 0.6,
  },
  backhand_topspin: {
    roll: t(-12, 15),
    pitch: t(-18, 12),
    netYawMagnitude: { min: 20, max: 65, preferred: 42 },
    rationale: "تاپ‌اسپین بک‌هند با صفحهٔ بسته و حرکت رو به بالا اجرا می‌شود.",
    confidence: 0.58,
  },
  push: {
    roll: t(0, 20),
    pitch: t(35, 15),
    netYawMagnitude: { min: 5, max: 30, preferred: 15 },
    rationale: "پوش با صفحهٔ باز و حرکت افقی آرام برای ایجاد بک‌اسپین کنترل‌شده اجرا می‌شود.",
    confidence: 0.62,
  },
  backspin_chop: {
    roll: t(0, 20),
    pitch: t(45, 15),
    netYawMagnitude: { min: 5, max: 35, preferred: 18 },
    rationale: "چاپ/بک‌اسپین دفاعی با صفحهٔ بازتر و حرکت رو به پایین اجرا می‌شود.",
    confidence: 0.55,
  },
  block: {
    roll: t(0, 18),
    pitch: t(-8, 12),
    netYawMagnitude: { min: 5, max: 30, preferred: 15 },
    rationale: "بلاک با صفحهٔ تقریباً ثابت و کمی بسته، بدون حرکت بزرگ اجرا می‌شود.",
    confidence: 0.6,
  },
  smash: {
    roll: t(0, 20),
    pitch: t(-12, 15),
    netYawMagnitude: { min: 15, max: 60, preferred: 35 },
    rationale: "اسمش با صفحهٔ کمی بسته و حرکت سریع و مستقیم رو به جلو اجرا می‌شود.",
    confidence: 0.55,
  },
  lob: {
    roll: t(0, 22),
    pitch: t(30, 18),
    netYawMagnitude: { min: 10, max: 45, preferred: 25 },
    rationale: "لوب با صفحهٔ باز و کمان عمودی بلند برای بالا بردن ایمن توپ اجرا می‌شود.",
    confidence: 0.45,
  },
  flick: {
    roll: t(0, 18),
    pitch: t(-12, 14),
    netYawMagnitude: { min: 8, max: 35, preferred: 18 },
    rationale: "فلیک با دامنهٔ کوچک، صفحهٔ کمی بسته و حرکت کوتاه مچ اجرا می‌شود.",
    confidence: 0.42,
  },
  serve: {
    roll: t(0, 20),
    pitch: t(0, 20),
    netYawMagnitude: { min: 10, max: 50, preferred: 25 },
    rationale: "سرویس تنوع بسیار زیادی دارد؛ تنها یک محدودهٔ محافظه‌کارانه ارائه می‌شود.",
    confidence: 0.35,
  },
  side_spin: {
    roll: t(0, 15),
    pitch: t(0, 15),
    netYawMagnitude: { min: 30, max: 90, preferred: 55 },
    rationale: "سایداسپین با چرخش افقی زیاد صفحهٔ راکت حول محور عمودی اجرا می‌شود.",
    confidence: 0.4,
  },
};

const UNAVAILABLE: TechniqueReference = {
  strokeType: "unknown",
  labelFa: STROKE_LABELS_FA.unknown,
  available: false,
  roll: null,
  pitch: null,
  netYawMagnitude: null,
  rationale: "نوع ضربه مشخص نیست؛ الگوی مرجع اختصاصی ارائه نمی‌شود تا از توصیهٔ نامعتبر پرهیز شود.",
  source: "coaching_standard",
  confidence: 0,
  caveats: GLOBAL_CAVEATS.slice(0, 1),
};

/** Look up the coaching-standard reference for a detected stroke type. */
export function getTechniqueReference(strokeType: StrokeType): TechniqueReference {
  if (strokeType === "unknown") {
    return UNAVAILABLE;
  }
  const spec = SPECS[strokeType];
  if (!spec) {
    return { ...UNAVAILABLE, strokeType };
  }
  return {
    strokeType,
    labelFa: STROKE_LABELS_FA[strokeType],
    available: true,
    roll: spec.roll,
    pitch: spec.pitch,
    netYawMagnitude: spec.netYawMagnitude,
    rationale: spec.rationale,
    source: "coaching_standard",
    confidence: spec.confidence,
    caveats: GLOBAL_CAVEATS,
  };
}

/**
 * Build the quaternion for the 3D reference racket from its target blade angles.
 * Yaw is fixed to 0 (a nominal forward heading) because absolute heading is not
 * observable; the reference is about blade TILT, not heading.
 */
export function referenceQuaternion(ref: TechniqueReference): [number, number, number, number] | null {
  if (!ref.available || !ref.roll || !ref.pitch) return null;
  return eulerToQuaternion(ref.roll.target, ref.pitch.target, 0);
}

export interface AxisDifference {
  axis: "roll" | "pitch";
  actual: number;
  target: number;
  tolerance: number;
  /** actual - target, degrees (signed) */
  difference: number;
  within: boolean;
}

export interface NetYawDifference {
  actual: number;
  refMin: number;
  refMax: number;
  within: boolean;
}

export type ReferenceStatus = "WITHIN_TARGET" | "DEVIATING" | "REFERENCE_UNAVAILABLE";

export interface ReferenceComparison {
  status: ReferenceStatus;
  strokeType: StrokeType;
  reference: TechniqueReference;
  roll: AxisDifference | null;
  pitch: AxisDifference | null;
  netYaw: NetYawDifference | null;
  confidence: number;
  note: string;
}

/**
 * Compare a player's impact-frame blade orientation against the coaching-standard
 * target for that stroke type. Roll and Pitch are gravity-referenced and therefore
 * directly comparable; Yaw is compared only as net horizontal-swing magnitude.
 */
export function compareToTechniqueReference(input: {
  strokeType: StrokeType;
  impactRollDeg: number;
  impactPitchDeg: number;
  netYawDeg: number;
}): ReferenceComparison {
  const reference = getTechniqueReference(input.strokeType);

  if (!reference.available || !reference.roll || !reference.pitch) {
    return {
      status: "REFERENCE_UNAVAILABLE",
      strokeType: input.strokeType,
      reference,
      roll: null,
      pitch: null,
      netYaw: null,
      confidence: 0,
      note: "برای این ضربه، الگوی مرجع معتبری در دسترس نیست.",
    };
  }

  const rollDiff = round(input.impactRollDeg - reference.roll.target, 1);
  const pitchDiff = round(input.impactPitchDeg - reference.pitch.target, 1);
  const roll: AxisDifference = {
    axis: "roll",
    actual: round(input.impactRollDeg, 1),
    target: reference.roll.target,
    tolerance: reference.roll.tolerance,
    difference: rollDiff,
    within: Math.abs(rollDiff) <= reference.roll.tolerance,
  };
  const pitch: AxisDifference = {
    axis: "pitch",
    actual: round(input.impactPitchDeg, 1),
    target: reference.pitch.target,
    tolerance: reference.pitch.tolerance,
    difference: pitchDiff,
    within: Math.abs(pitchDiff) <= reference.pitch.tolerance,
  };

  let netYaw: NetYawDifference | null = null;
  if (reference.netYawMagnitude) {
    const mag = round(Math.abs(input.netYawDeg), 1);
    netYaw = {
      actual: mag,
      refMin: reference.netYawMagnitude.min,
      refMax: reference.netYawMagnitude.max,
      within: mag >= reference.netYawMagnitude.min && mag <= reference.netYawMagnitude.max,
    };
  }

  const within = roll.within && pitch.within && (netYaw ? netYaw.within : true);

  return {
    status: within ? "WITHIN_TARGET" : "DEVIATING",
    strokeType: input.strokeType,
    reference,
    roll,
    pitch,
    netYaw,
    confidence: reference.confidence,
    note: within
      ? "زاویه صفحهٔ راکت شما در محدودهٔ الگوی مرجع این ضربه قرار دارد."
      : "زاویه صفحهٔ راکت شما با محدودهٔ الگوی مرجع این ضربه اختلاف دارد.",
  };
}

function round(v: number, dp = 1): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
