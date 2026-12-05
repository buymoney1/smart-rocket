import type { OrientationFrame, OrientationSummary } from "@/lib/sensor/orientation3d";
import type { OrientationReferenceComparison } from "@/lib/benchmark/orientation-reference";

/**
 * Visual angle coaching. Every message is gated on real data support:
 * - "unstable / abrupt change" messages come from per-frame angle variability.
 * - "open / closed too much" messages are ONLY produced when a valid reference
 *   exists (otherwise we cannot know what the correct angle for the technique is).
 * - If the stroke type is unknown, no type-specific technique claim is made.
 */

export type OrientationInsightKind = "INFO" | "WARNING" | "CORRECTION";

export interface OrientationInsight {
  kind: OrientationInsightKind;
  title: string;
  body: string;
  /** reason this advice is shown */
  reason: string;
  currentAngleDeg?: number;
  referenceAngleDeg?: number;
  differenceDeg?: number;
  /** how to correct (only when applicable) */
  fix?: string;
  confidence: number;
}

function std(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const v = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(v);
}

export function generateOrientationInsights(
  frames: OrientationFrame[],
  summary: OrientationSummary,
  comparison?: OrientationReferenceComparison
): OrientationInsight[] {
  const out: OrientationInsight[] = [];

  if (frames.length < 10) {
    out.push({
      kind: "INFO",
      title: "داده کافی برای تحلیل زاویه نیست",
      body: "برای تحلیل زاویه راکت، حداقلی از فریم‌های معتبر لازم است. حرکت طولانی‌تری ثبت کنید.",
      reason: `تنها ${frames.length} فریم معتبر موجود است.`,
      confidence: 0.3,
    });
    return out;
  }

  if (summary.quality === "UNRELIABLE") {
    out.push({
      kind: "WARNING",
      title: "کیفیت داده برای تحلیل زاویه پایین است",
      body:
        "به دلیل اشباع یا نویز، تخمین زاویه در این جلسه قابل اتکا نیست. برای تحلیل دقیق‌تر، دستگاه را کالیبره و با حرکت ملایم‌تر تمرین کنید.",
      reason: `میانگین اطمینان تخمین ${(summary.meanConfidence * 100).toFixed(0)}٪ است.`,
      confidence: 0.5,
    });
  }

  const rolls = frames.map((f) => f.rollDeg);
  const pitches = frames.map((f) => f.pitchDeg);

  let maxStepRoll = 0;
  let maxStepPitch = 0;
  for (let i = 1; i < frames.length; i++) {
    maxStepRoll = Math.max(maxStepRoll, Math.abs(frames[i].rollDeg - frames[i - 1].rollDeg));
    maxStepPitch = Math.max(maxStepPitch, Math.abs(frames[i].pitchDeg - frames[i - 1].pitchDeg));
  }

  const rollStd = std(rolls);
  const pitchStd = std(pitches);

  // Abrupt angle change during the motion (data-supported, stroke-agnostic).
  if (maxStepRoll > 25 || maxStepPitch > 25) {
    out.push({
      kind: "WARNING",
      title: "تغییر ناگهانی زاویه در حین حرکت",
      body:
        "زاویه صفحه راکت در یک بازه بسیار کوتاه تغییر بزرگی داشته است؛ این می‌تواند نشانه حرکت شتاب‌زده یا ناپایدار باشد.",
      reason: `بیشترین تغییر زاویه در یک فریم: Roll ${maxStepRoll.toFixed(0)}° / Pitch ${maxStepPitch.toFixed(0)}°.`,
      currentAngleDeg: Math.max(maxStepRoll, maxStepPitch),
      fix: "حرکت را روان‌تر و با شتاب تدریجی اجرا کنید و از تغییر مسیر ناگهانی راکت پرهیز کنید.",
      confidence: 0.6,
    });
  }

  // Angle instability across the motion (data-supported).
  if (rollStd > 12 || pitchStd > 12) {
    out.push({
      kind: "WARNING",
      title: "کنترل زاویه در طول حرکت ناپایدار است",
      body:
        "پراکندگی زاویه صفحه راکت در طول حرکت زیاد است؛ تلاش کنید زاویه صفحه را در طول ضربه یکنواخت‌تر نگه دارید.",
      reason: `انحراف معیار زاویه: Roll ${rollStd.toFixed(1)}° / Pitch ${pitchStd.toFixed(1)}°.`,
      currentAngleDeg: Math.max(rollStd, pitchStd),
      fix: "تمرین آهسته با حفظ زاویه ثابت صفحه راکت و تکرار الگوی یکسان انجام دهید.",
      confidence: 0.6,
    });
  }

  // Reference-driven open/closed correction (ONLY with a valid reference).
  if (comparison?.status === "VALID" && comparison.withinTolerance === false) {
    const rollDiff = comparison.rollDiffDeg ?? 0;
    const dir = rollDiff > 0 ? "بسته‌تر" : "بازتر";
    out.push({
      kind: "CORRECTION",
      title: `زاویه صفحه راکت نسبت به مرجع ${rollDiff > 0 ? "بیش از حد بسته" : "بیش از حد باز"} است`,
      body: `زاویه فعلی شما با الگوی مرجع برای این نوع ضربه اختلاف دارد. صفحه راکت را کمی ${dir} کنید.`,
      reason: `اختلاف Roll: ${rollDiff.toFixed(1)}° (محدوده مجاز ±${comparison.rollToleranceDeg ?? "?"}°).`,
      currentAngleDeg: comparison.playerRollDeg ?? undefined,
      referenceAngleDeg: comparison.refRollDeg ?? undefined,
      differenceDeg: rollDiff,
      fix: `طوری راکت را بگیرید که صفحه آن حدود ${dir} شود تا به محدوده مرجع نزدیک شوید.`,
      confidence: 0.7,
    });
  }

  if (out.length === 0) {
    out.push({
      kind: "INFO",
      title: "زاویه راکت پایدار است",
      body: "در این بازه، نوسان و تغییر ناگهانی قابل توجهی در زاویه صفحه راکت مشاهده نشد.",
      reason: `انحراف معیار زاویه پایین بود (Roll ${rollStd.toFixed(1)}° / Pitch ${pitchStd.toFixed(1)}°).`,
      confidence: 0.6,
    });
  }

  return out;
}
