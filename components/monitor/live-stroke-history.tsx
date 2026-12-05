"use client";

import { History, ListChecks } from "lucide-react";
import { Card, CardTitle, Badge, Stat } from "@/components/ui/primitives";
import type { LiveStrokeAnalysis, StrokeType } from "@/lib/motion/types";
import { STROKE_LABELS_FA } from "@/lib/motion/types";

interface TypeCount {
  type: StrokeType;
  count: number;
}

function confidenceTone(c: number): "emerald" | "amber" | "rose" {
  return c >= 0.6 ? "emerald" : c >= 0.4 ? "amber" : "rose";
}

/**
 * Stroke history (newest first) plus lightweight session stats computed from the
 * recorded analyses. All values come from real detected strokes.
 */
export function LiveStrokeHistory({ strokes }: { strokes: LiveStrokeAnalysis[] }) {
  const total = strokes.length;

  const byType = new Map<StrokeType, number>();
  for (const s of strokes) byType.set(s.classification.type, (byType.get(s.classification.type) ?? 0) + 1);
  const typeCounts: TypeCount[] = [...byType.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);

  const scored = strokes.filter((s) => s.technique.total !== null);
  const avgTechnique =
    scored.length > 0
      ? scored.reduce((a, s) => a + (s.technique.total ?? 0), 0) / scored.length
      : null;
  const avgConfidence =
    total > 0 ? strokes.reduce((a, s) => a + s.classification.confidence, 0) / total : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="ضربات شناسایی‌شده" value={total} icon={ListChecks} tone="emerald" />
        <Stat
          label="میانگین امتیاز تکنیک"
          value={avgTechnique === null ? "—" : avgTechnique.toFixed(0)}
          icon={ListChecks}
        />
        <Stat
          label="میانگین اطمینان"
          value={avgConfidence === null ? "—" : `${Math.round(avgConfidence * 100)}٪`}
          icon={ListChecks}
          tone="amber"
        />
      </div>

      <Card>
        <CardTitle icon={History}>تاریخچه ضربات</CardTitle>
        {total === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">هنوز ضربه‌ای ثبت نشده است.</p>
        ) : (
          <>
            {typeCounts.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {typeCounts.map((tc) => (
                  <Badge key={tc.type} tone="slate">
                    {STROKE_LABELS_FA[tc.type]} × {tc.count}
                  </Badge>
                ))}
              </div>
            )}
            <ul className="max-h-72 space-y-1.5 overflow-y-auto pl-1">
              {strokes
                .slice()
                .reverse()
                .map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-slate-800/30 px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-[10px] text-slate-500 numeric" dir="ltr">
                        #{s.id}
                      </span>
                      <span className="truncate font-medium text-slate-200">
                        {STROKE_LABELS_FA[s.classification.type]}
                      </span>
                      <Badge tone={confidenceTone(s.classification.confidence)}>
                        {Math.round(s.classification.confidence * 100)}٪
                      </Badge>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-slate-400 numeric" dir="ltr">
                      <span>{Math.round(s.features.peakGyroDps)} dps</span>
                      <span className="text-slate-600">·</span>
                      <span
                        className={
                          s.technique.total === null
                            ? "text-slate-500"
                            : s.technique.total >= 70
                              ? "text-emerald-400"
                              : s.technique.total >= 50
                                ? "text-amber-400"
                                : "text-rose-400"
                        }
                      >
                        {s.technique.total === null ? "—" : s.technique.total.toFixed(0)}
                      </span>
                    </div>
                  </li>
                ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
