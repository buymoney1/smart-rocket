import { Lightbulb, TrendingUp, AlertTriangle, Dumbbell } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { INSIGHT_KIND_FA } from "@/lib/display";
import type { Insight, ExercisePrescription } from "@/lib/coaching/insights";

function ExerciseBlock({ ex }: { ex: ExercisePrescription }) {
  return (
    <div className="mt-3 rounded-xl border border-white/5 bg-slate-950/40 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-emerald-300">
        <Dumbbell className="size-3.5" />
        {ex.name}
      </div>
      <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400">
        <div>ست: <span className="numeric text-slate-200">{ex.sets}</span></div>
        <div>تکرار: <span className="numeric text-slate-200">{ex.reps}</span></div>
        <div>استراحت: <span className="numeric text-slate-200">{ex.restSec}s</span></div>
      </div>
      <div className="mt-2 text-[11px] text-slate-400">معیار موفقیت: {ex.successCriteria}</div>
      <div className="text-[11px] text-slate-500">ارزیابی مجدد پس از {ex.reevaluateAfterDays} روز</div>
    </div>
  );
}

export function InsightList({ insights }: { insights: Insight[] }) {
  if (insights.length === 0) {
    return <p className="text-sm text-slate-500">پیشنهادی موجود نیست.</p>;
  }

  return (
    <div className="space-y-3">
      {insights.map((insight, idx) => {
        const kind = INSIGHT_KIND_FA[insight.kind] ?? INSIGHT_KIND_FA.RECOMMENDATION;
        const Icon = insight.kind === "STRENGTH" ? TrendingUp : insight.kind === "WEAKNESS" ? AlertTriangle : Lightbulb;
        return (
          <Card key={idx} className="p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-800/60 text-slate-300">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={kind.tone}>{kind.label}</Badge>
                  <span className="text-sm font-medium text-slate-200">{insight.title}</span>
                  {typeof insight.confidence === "number" && (
                    <span className="text-[10px] text-slate-500">اطمینان: {Math.round(insight.confidence * 100)}٪</span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-6 text-slate-400">{insight.body}</p>
                {insight.exercise && <ExerciseBlock ex={insight.exercise} />}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
