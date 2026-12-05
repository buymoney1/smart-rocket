"use client";

import { Target, Crosshair, Info, Sparkles, Waves } from "lucide-react";
import { Card, CardTitle, Badge, ScoreRing, ScoreBar, EmptyState } from "@/components/ui/primitives";
import type { LiveStrokeAnalysis } from "@/lib/motion/types";
import { STROKE_LABELS_FA } from "@/lib/motion/types";

function confidenceTone(c: number): "emerald" | "amber" | "rose" {
  return c >= 0.6 ? "emerald" : c >= 0.4 ? "amber" : "rose";
}

/** Latest detected stroke: type + confidence, technique score, kinematics, coaching. */
export function LiveStrokePanel({ analysis }: { analysis: LiveStrokeAnalysis | null }) {
  if (!analysis) {
    return (
      <Card>
        <CardTitle icon={Target}>آخرین ضربه شناسایی‌شده</CardTitle>
        <EmptyState
          icon={Target}
          title="هنوز ضربه‌ای شناسایی نشده"
          description="پس از اتصال راکت و اجرای حرکت، نوع ضربه، امتیاز تکنیک و پیشنهاد مربی اینجا نمایش داده می‌شود."
        />
      </Card>
    );
  }

  const { classification: cls, technique, kinematics: k, features: f } = analysis;
  const confTone = confidenceTone(cls.confidence);

  return (
    <Card>
      <CardTitle
        icon={Target}
        action={<Badge tone={confTone}>اطمینان {Math.round(cls.confidence * 100)}٪</Badge>}
      >
        آخرین ضربه شناسایی‌شده
      </CardTitle>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <div className="text-2xl font-bold text-emerald-300">{STROKE_LABELS_FA[cls.type]}</div>
          <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
            <Badge tone="slate">اوج زاویه‌ای {Math.round(f.peakGyroDps)} dps</Badge>
            <Badge tone="slate">اوج شتاب {f.peakAccelG.toFixed(1)} g</Badge>
            <Badge tone="slate">مدت {Math.round(f.durationMs)} ms</Badge>
          </div>
        </div>
        <div className="flex flex-col items-center">
          <ScoreRing value={technique.total} />
          <span className="mt-1 text-[11px] text-slate-500">امتیاز تکنیک</span>
        </div>
      </div>

      {/* Technique components */}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <ScoreBar label="روانی حرکت" value={technique.components.smoothness} />
        <ScoreBar label="پایداری زاویه" value={technique.components.orientationSteadiness} />
        <ScoreBar label="کنترل ضربه‌پذیری (Jerk)" value={technique.components.jerkControl} />
        <ScoreBar label="اطمینان تخمین" value={technique.components.estimateConfidence} />
      </div>

      {/* Kinematics */}
      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {[
          { k: "Roll ضربه", v: `${k.impactRollDeg.toFixed(0)}°` },
          { k: "Pitch ضربه", v: `${k.impactPitchDeg.toFixed(0)}°` },
          { k: "تغییر Pitch", v: `${k.pitchChangeDeg.toFixed(0)}°` },
          { k: "چرخش عمودی", v: `${Math.round(k.verticalMotion * 100)}٪` },
        ].map((item) => (
          <div key={item.k} className="rounded-xl border border-white/5 bg-slate-800/30 p-2">
            <div className="text-[10px] text-slate-500">{item.k}</div>
            <div className="numeric font-mono text-sm text-slate-100" dir="ltr">
              {item.v}
            </div>
          </div>
        ))}
      </div>

      {/* Coaching report */}
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-emerald-400" />
        <p className="text-[12px] leading-6 text-slate-200">{analysis.coaching}</p>
      </div>

      {/* Reasons (data-grounded) */}
      {cls.reasons.length > 0 && (
        <ul className="mt-3 space-y-1">
          {cls.reasons.map((r, i) => (
            <li key={i} className="flex items-start gap-1.5 text-[11px] leading-5 text-slate-400">
              <span className="mt-1 size-1 shrink-0 rounded-full bg-slate-500" />
              {r}
            </li>
          ))}
        </ul>
      )}

      {/* Reference hints (overall distribution only) */}
      <div className="mt-4 rounded-xl border border-white/5 bg-slate-900/40 p-3">
        <div className="mb-2 flex items-center gap-2 text-[11px] text-slate-400">
          <Crosshair className="size-3.5 text-sky-400" />
          مقایسه با توزیع کلی مرجع (تخمینی)
          <Badge tone="sky">Estimated</Badge>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {analysis.reference.map((hint) => (
            <div key={hint.metric} className="rounded-lg bg-slate-800/40 p-2 text-[11px]">
              <div className="text-slate-500">
                {hint.metric === "peakGyroDps" ? "اوج سرعت زاویه‌ای" : "اوج شتاب"}
              </div>
              <div className="numeric mt-0.5 flex items-center justify-between text-slate-200" dir="ltr">
                <span>{hint.playerValue}</span>
                <span className="text-slate-500">
                  {hint.metric === "peakGyroDps" ? "dps" : "g"} · z={hint.zScore}
                </span>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-slate-500">
          <Info className="mt-0.5 size-3 shrink-0" />
          مقایسه با توزیع کلی انجام می‌شود، نه با الگوی همان نوع ضربه. مرجع اختصاصی هر
          نوع ضربه (زاویه و تکنیک) هنوز در دسترس نیست.
        </p>
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-4 text-slate-500">
        <Waves className="mt-0.5 size-3 shrink-0" />
        طبقه‌بندی نوع ضربه قاعده‌محور و مبتنی بر IMU شش‌محورهٔ واقعی است (نه مدل آموزش‌دیده). برخورد توپ
        و نوع چرخش توپ با این سنسور قابل تشخیص قطعی نیست.
      </p>
    </Card>
  );
}
