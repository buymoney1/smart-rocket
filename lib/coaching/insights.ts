import type { MetricComparison } from "@/lib/benchmark/comparison";
import { METRIC_LABELS_FA } from "@/lib/benchmark/reference";
import type { ScoreBreakdown } from "@/lib/analytics/scoring";
import type { SwingModeClassification } from "@/lib/sensor/types";

export interface ExercisePrescription {
  name: string;
  sets: number;
  reps: number;
  restSec: number;
  successCriteria: string;
  reevaluateAfterDays: number;
}

export interface Insight {
  kind: "STRENGTH" | "WEAKNESS" | "RECOMMENDATION";
  title: string;
  body: string;
  metric?: string;
  playerValue?: number;
  referenceValue?: number;
  difference?: number;
  confidence?: number;
  exercise?: ExercisePrescription;
}

const SCORE_LABELS_FA: Record<string, string> = {
  movementConsistency: "ثبات حرکت",
  accelerationControl: "کنترل شتاب",
  motionStability: "پایداری حرکت",
  repeatability: "تکرارپذیری",
  swingControl: "کنترل ضربه",
};

/**
 * Rule-based coaching engine. Consumes real derived metrics only (scores +
 * reference comparisons) and produces measurable, data-linked advice.
 *
 * It deliberately avoids claiming fine-grained biomechanics (elbow, wrist,
 * full-body technique) because the sensor only measures racket kinematics.
 * An LLM may later rephrase these insights, but the underlying numbers are
 * computed here deterministically.
 */
export function generateInsights(
  scores: ScoreBreakdown,
  comparisons: MetricComparison[],
  modeDistribution: Record<string, number>
): Insight[] {
  const insights: Insight[] = [];

  // --- Score-component driven strengths / weaknesses -----------------------
  for (const [key, label] of Object.entries(SCORE_LABELS_FA)) {
    const value = (scores as unknown as Record<string, number | null>)[key];
    if (value === null || value === undefined) continue;

    if (value >= 70) {
      insights.push({
        kind: "STRENGTH",
        title: `${label} در سطح مطلوب`,
        body: `${label} شما ${value} از ۱۰۰ است. این شاخص از پراکندگی حرکات ثبت‌شده محاسبه شده و نشان می‌دهد حرکت شما یکنواخت است.`,
        metric: key,
        playerValue: value,
        confidence: 0.7,
      });
    } else if (value < 55) {
      const exercise = exerciseFor(key);
      insights.push({
        kind: "WEAKNESS",
        title: `فرصت بهبود در ${label}`,
        body: `${label} شما ${value} از ۱۰۰ است که پایین‌تر از محدوده مطلوب (۷۰+) قرار دارد. برای بهبود، تمرین زیر را انجام دهید.`,
        metric: key,
        playerValue: value,
        confidence: 0.65,
        exercise,
      });
    }
  }

  // --- Reference-deviation driven insights --------------------------------
  for (const c of comparisons) {
    if (c.status !== "ESTIMATED" || c.zScore === null) continue;
    if (Math.abs(c.zScore) < 1.5) continue;

    const label = METRIC_LABELS_FA[c.metric];
    const dir = c.zScore > 0 ? "بالاتر" : "پایین‌تر";
    insights.push({
      kind: "RECOMMENDATION",
      title: `${label} نسبت به مرجع ${dir} است`,
      body:
        `مقدار شما ${c.playerValue} در برابر میانگین مرجع ${c.referenceMean} قرار دارد ` +
        `(اختلاف ${c.percentageDifference ?? 0}٪، z=${c.zScore}). ` +
        `توجه: بیشتر بودن یک شاخص الزاماً بهتر نیست؛ این مقایسه صرفاً موقعیت آماری شما را نشان می‌دهد.`,
      metric: c.metric,
      playerValue: c.playerValue ?? undefined,
      referenceValue: c.referenceMean ?? undefined,
      difference: c.absoluteDifference ?? undefined,
      confidence: c.confidence,
    });
  }

  // --- Distribution insight ------------------------------------------------
  const total = Object.values(modeDistribution).reduce((a, b) => a + b, 0);
  if (total > 0) {
    const power = modeDistribution["full_power_stroke"] ?? 0;
    const ratio = power / total;
    if (ratio > 0.8) {
      insights.push({
        kind: "RECOMMENDATION",
        title: "اکثر حرکات با شدت بالا ثبت شده‌اند",
        body: `حدود ${Math.round(ratio * 100)}٪ ضربات در حالت شدت بالا طبقه‌بندی شده‌اند. برای توسعه کنترل، تمرین با شدت متوسط و هدف‌گیری دقیق را در برنامه بگنجانید.`,
        confidence: 0.5,
        exercise: {
          name: "تمرین کنترل با شدت متوسط",
          sets: 4,
          reps: 20,
          restSec: 60,
          successCriteria: "حفظ پراکندگی سرعت زاویه‌ای زیر ۱۵٪ در هر ست",
          reevaluateAfterDays: 14,
        },
      });
    }
  }

  if (insights.length === 0) {
    insights.push({
      kind: "RECOMMENDATION",
      title: "داده کافی برای تحلیل عمیق نیست",
      body: "برای دریافت تحلیل معنادار، جلسه‌ای با تعداد بیشتری ضربه ثبت کنید (حداقل ۵ تا ۱۰ ضربه).",
      confidence: 0.3,
    });
  }

  return insights;
}

function exerciseFor(key: string): ExercisePrescription {
  const map: Record<string, ExercisePrescription> = {
    movementConsistency: {
      name: "تمرین الگوی تکرارشونده فورهند",
      sets: 4,
      reps: 15,
      restSec: 45,
      successCriteria: "کاهش ضریب تغییرات سرعت زاویه‌ای اوج به زیر ۱۰٪",
      reevaluateAfterDays: 14,
    },
    accelerationControl: {
      name: "تمرین کنترل دامنه شتاب",
      sets: 3,
      reps: 15,
      restSec: 60,
      successCriteria: "کاهش ضریب تغییرات اوج شتاب به زیر ۱۰٪",
      reevaluateAfterDays: 14,
    },
    motionStability: {
      name: "تمرین نرم‌سازی مسیر حرکت (Shadow Swing)",
      sets: 3,
      reps: 20,
      restSec: 40,
      successCriteria: "افزایش میانگین شاخص smoothness بالای ۰٫۶",
      reevaluateAfterDays: 10,
    },
    repeatability: {
      name: "تمرین تکرارپذیری ضربه در آهنگ ثابت",
      sets: 5,
      reps: 12,
      restSec: 50,
      successCriteria: "کاهش پراکندگی ترکیبی شتاب/سرعت به زیر ۱۲٪",
      reevaluateAfterDays: 14,
    },
    swingControl: {
      name: "تمرین کنترل ضربه (Jerk Reduction)",
      sets: 3,
      reps: 15,
      restSec: 60,
      successCriteria: "کاهش میانگین jerk در هر ست",
      reevaluateAfterDays: 12,
    },
  };
  return (
    map[key] ?? {
      name: "تمرین عمومی تکرار حرکات",
      sets: 3,
      reps: 15,
      restSec: 60,
      successCriteria: "بهبود تدریجی شاخص‌های جلسه بعد",
      reevaluateAfterDays: 14,
    }
  );
}
