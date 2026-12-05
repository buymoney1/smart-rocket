import type { StrokeFeatures } from "@/lib/sensor/types";
import { STROKE_LABELS_FA, type ClassificationResult, type Handedness, type StrokeKinematics, type StrokeType } from "./types";

/**
 * Heuristic table-tennis stroke classifier.
 *
 * This is a documented rule-based decision tree over real IMU-derived features.
 * It is NOT a trained model and is NOT validated against labelled stroke data
 * (the reference dataset has no stroke-type labels). Confidence is deliberately
 * capped (<= 0.75) and reasons are surfaced in the UI. The single seam
 * `classifyStrokeType()` is where a future ML classifier would be plugged in.
 *
 * Scientific limits (surfaced in the UI):
 * - A single 6-axis IMU cannot detect ball contact, contact point, or true spin.
 * - Forehand/backhand is inferred from the SIGN of the accumulated world-vertical
 *   rotation and the player's handedness; this mapping is an ASSUMPTION to be
 *   validated with the physical racket.
 * - Serve/flick are low-amplitude motions that overlap deliberately; they are only
 *   reported at low confidence, never as certain.
 */

export interface ClassifierInput {
  features: StrokeFeatures;
  kinematics: StrokeKinematics;
  handedness: Handedness;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r0 = (v: number) => Math.round(v);

export function classifyStrokeType(input: ClassifierInput): ClassificationResult {
  const { features: f, kinematics: k } = input;
  const handedness: Handedness = input.handedness;
  const assumedHand = handedness === "UNKNOWN";
  const effHand: "RIGHT" | "LEFT" = handedness === "LEFT" ? "LEFT" : "RIGHT";

  const speed = f.peakGyroDps;
  const accel = f.peakAccelG;
  const dur = f.durationMs;
  const meanSpeed = f.meanGyroDps;
  const vm = k.verticalMotion; // high = loop/topspin-like, low = horizontal
  const pitchChange = k.pitchChangeDeg;
  const yaw = k.integratedYawDeg;
  const smoothness = f.smoothness;

  const reasons: string[] = [];

  // Handedness assumption for the fore/back sign convention.
  // RIGHT: positive net vertical rotation -> forehand; LEFT: reversed.
  const sideKnown = Math.abs(yaw) >= 15;
  const isForehand = effHand === "LEFT" ? yaw < 0 : yaw >= 0;

  let type: StrokeType = "unknown";
  let confidence = 0.3;

  if (speed < 110 && dur < 220 && accel < 1.5) {
    // Very low speed, short, low accel -> a controlled block.
    type = "block";
    confidence = 0.55;
    reasons.push(
      `سرعت زاویه‌ای پایین (${r0(speed)} dps) و مدت کوتاه (${r0(dur)} ms) با الگوی بلاک سازگار است.`
    );
  } else if (speed > 550 && accel > 2.4) {
    // Explosive speed + high impact accel -> smash.
    type = "smash";
    confidence = 0.6;
    reasons.push(
      `اوج سرعت زاویه‌ای و شتاب بسیار بالا (${r0(speed)} dps، ${accel.toFixed(1)} g) نشانه اسمش است.`
    );
  } else if (vm < 0.38 && speed < 300 && pitchChange < -8) {
    // Horizontal, slower, blade closing downward -> backspin / chop.
    type = "backspin_chop";
    confidence = 0.5;
    reasons.push("حرکت غالب افقی با بسته‌شدن زاویه صفحه و سرعت پایین؛ الگوی چاپ/بک‌اسپین.");
  } else if (vm < 0.38 && speed < 220) {
    // Gentle, horizontal, slow -> push.
    type = "push";
    confidence = 0.5;
    reasons.push(`حرکت آرام و افقی (${r0(speed)} dps) الگوی پوش را پشتیبانی می‌کند.`);
  } else if (vm > 0.55 && speed > 250) {
    // Vertically-dominant, fast motion -> loop / topspin.
    if (speed > 420) {
      type = isForehand ? "forehand_loop" : "backhand_loop";
      confidence = 0.6;
      reasons.push(
        `حرکت عمودی غالب با سرعت بالا (${r0(speed)} dps) و صفحه ${isForehand ? "فورهند" : "بک‌هند"} نشانه لوپ است.`
      );
    } else {
      type = isForehand ? "forehand_topspin" : "backhand_topspin";
      confidence = 0.5;
      reasons.push("حرکت عمودی غالب با سرعت متوسط؛ الگوی تاپ‌اسپین.");
    }
  } else if (vm > 0.45 && dur > 550 && speed < 240) {
    // Long, slow, loopy arc -> lob.
    type = "lob";
    confidence = 0.45;
    reasons.push(`مدت طولانی (${r0(dur)} ms) و سرعت پایین با کمان عمودی؛ الگوی لوب.`);
  } else if (dur < 200 && speed >= 120 && speed <= 400 && accel < 2 && vm > 0.4) {
    // Short, quick, low-amplitude flick-like motion.
    type = "flick";
    confidence = 0.4;
    reasons.push("حرکت کوتاه و سریع با دامنه کم؛ به‌طور محافظه‌کارانه فلیک در نظر گرفته شد.");
  } else if (speed >= 110) {
    // Default: horizontal drive on the inferred side.
    type = isForehand ? "forehand_drive" : "backhand_drive";
    confidence = 0.5;
    reasons.push(
      `حرکت عمدتاً افقی با سرعت متوسط (${r0(speed)} dps، میانگین ${r0(meanSpeed)} dps)؛ الگوی درایو ${isForehand ? "فورهند" : "بک‌هند"}.`
    );
  } else {
    type = "unknown";
    confidence = 0.3;
    reasons.push("ویژگی‌های حرکتی برای یک طبقه‌بندی مطمئن کافی نیستند.");
  }

  // --- Honest confidence adjustments ---------------------------------------
  if (!sideKnown) {
    reasons.push("جهت افقی حرکت (فورهند/بک‌هند) با اطمینان کم تشخیص داده شد.");
    if (type !== "unknown") confidence -= 0.06;
  }
  if (assumedHand) {
    reasons.push("دست غالب نامشخص بود؛ سمت راست فرض شد (برای دقت بیشتر در پروفایل ثبت کنید).");
    if (type !== "unknown") confidence -= 0.05;
  }
  if (k.quality === "UNRELIABLE") {
    reasons.push("کیفیت تخمین وضعیت پایین است؛ نوع ضربه را با احتیاط تفسیر کنید.");
    if (type !== "unknown") confidence -= 0.1;
  } else if (k.quality === "DEGRADED") {
    if (type !== "unknown") confidence -= 0.04;
  }
  if (type !== "unknown" && smoothness < 0.35) {
    reasons.push("ناهمواری حرکت زیاد است؛ ممکن است مرز بین دو نوع ضربه مبهم باشد.");
    confidence -= 0.03;
  }

  confidence = clamp(confidence, 0.2, 0.75);

  return {
    type,
    labelFa: STROKE_LABELS_FA[type],
    confidence: round(confidence, 2),
    handedness,
    reasons,
  };
}

function round(v: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
