import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Activity,
  Gauge,
  Timer,
  Sparkles,
  GitCompareArrows,
  HeartPulse,
  Cpu,
} from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { getSessionDetail, ServiceError } from "@/lib/sessions/service";
import { Card, CardTitle, Badge, ScoreRing, ScoreBar, EmptyState } from "@/components/ui/primitives";
import { ComparisonTable } from "@/components/analysis/comparison-table";
import { InsightList } from "@/components/analysis/insight-list";
import { MODE_LABELS_FA, SESSION_STATUS_FA } from "@/lib/display";
import { formatDate, formatDuration, fmt } from "@/lib/utils";
import type { MetricComparison } from "@/lib/benchmark/comparison";
import type { Insight } from "@/lib/coaching/insights";
import type { SensorHealth } from "@/lib/sensor/types";

interface ScoreDetails {
  strokeCount?: number;
  cvPeakGyro?: number | null;
  cvPeakAccel?: number | null;
  meanJerk?: number | null;
  meanSmoothness?: number | null;
  componentsUsed?: string[];
  notes?: string[];
  aggregate?: {
    strokeCount: number;
    peakAccelG: number;
    meanAccelG: number;
    peakGyroDps: number;
    meanGyroDps: number;
  };
  modeDistribution?: Record<string, number>;
  comparisons?: MetricComparison[];
  health?: SensorHealth;
}

export default async function SessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();

  let session;
  try {
    session = await getSessionDetail(user.id, id);
  } catch (err) {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  }

  const score = session.scores[0] ?? null;
  const details = (score?.details as ScoreDetails | null) ?? null;
  const comparisons = details?.comparisons ?? [];
  const modeDistribution = details?.modeDistribution ?? {};
  const aggregate = details?.aggregate ?? null;
  const health = details?.health ?? null;

  const insights: Insight[] = session.insights.map((i) => ({
    kind: i.kind as Insight["kind"],
    title: i.title,
    body: i.body,
    metric: i.metric ?? undefined,
    playerValue: i.playerValue ?? undefined,
    referenceValue: i.referenceValue ?? undefined,
    difference: i.difference ?? undefined,
    confidence: i.confidence ?? undefined,
    exercise: (i.exercise as unknown as Insight["exercise"]) ?? undefined,
  }));

  const totalModes = Object.values(modeDistribution).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/sessions"
            className="flex size-9 items-center justify-center rounded-xl border border-white/10 text-slate-400 hover:bg-white/5"
          >
            <ArrowRight className="size-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-100">جزئیات جلسه</h1>
            <p className="text-xs text-slate-500">{formatDate(session.createdAt)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={session.status === "COMPLETED" ? "emerald" : "amber"}>
            {SESSION_STATUS_FA[session.status] ?? session.status}
          </Badge>
          {session.device && <Badge tone="sky">{session.device.name}</Badge>}
        </div>
      </div>

      {!score || session.status !== "COMPLETED" ? (
        <EmptyState
          icon={Activity}
          title="این جلسه هنوز پردازش نشده است"
          description="تحلیل و امتیاز پس از پایان و پردازش جلسه در دسترس قرار می‌گیرد."
        />
      ) : (
        <>
          {/* Overview */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="flex flex-col items-center justify-center gap-3">
              <ScoreRing value={score.overall ?? null} />
              <div className="text-center">
                <div className="text-sm font-semibold text-slate-200">امتیاز کلی</div>
                <div className="text-[11px] text-slate-500">نسخه الگوریتم: {score.algorithmVersion}</div>
              </div>
            </Card>

            <Card className="lg:col-span-2">
              <CardTitle icon={Gauge}>شاخص‌های عملکرد</CardTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                <ScoreBar label="ثبات حرکت" value={score.movementConsistency ?? null} />
                <ScoreBar label="کنترل شتاب" value={score.accelerationControl ?? null} />
                <ScoreBar label="پایداری حرکت" value={score.motionStability ?? null} />
                <ScoreBar label="تکرارپذیری" value={score.repeatability ?? null} />
                <ScoreBar label="کنترل ضربه" value={score.swingControl ?? null} />
                <ScoreBar label="فورهند" value={score.forehand ?? null} />
                <ScoreBar label="بک‌هند" value={score.backhand ?? null} />
                <ScoreBar label="سرویس" value={score.serve ?? null} />
              </div>
              {details?.notes && details.notes.length > 0 && (
                <ul className="mt-4 space-y-1 border-t border-white/5 pt-3 text-[11px] text-slate-500">
                  {details.notes.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Session stats */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="flex items-center gap-3">
              <Timer className="size-5 text-emerald-400" />
              <div>
                <div className="text-[11px] text-slate-500">مدت جلسه</div>
                <div className="numeric text-lg font-bold text-slate-100">{formatDuration(session.durationSec)}</div>
              </div>
            </Card>
            <Card className="flex items-center gap-3">
              <Activity className="size-5 text-emerald-400" />
              <div>
                <div className="text-[11px] text-slate-500">تعداد ضربه</div>
                <div className="numeric text-lg font-bold text-slate-100">{session.strokeCount}</div>
              </div>
            </Card>
            <Card className="flex items-center gap-3">
              <Activity className="size-5 text-emerald-400" />
              <div>
                <div className="text-[11px] text-slate-500">اوج سرعت زاویه‌ای</div>
                <div className="numeric text-lg font-bold text-slate-100">{fmt(aggregate?.peakGyroDps)} <span className="text-xs text-slate-500">dps</span></div>
              </div>
            </Card>
            <Card className="flex items-center gap-3">
              <Activity className="size-5 text-emerald-400" />
              <div>
                <div className="text-[11px] text-slate-500">اوج شتاب</div>
                <div className="numeric text-lg font-bold text-slate-100">{fmt(aggregate?.peakAccelG)} <span className="text-xs text-slate-500">g</span></div>
              </div>
            </Card>
          </div>

          {/* Mode distribution */}
          {totalModes > 0 && (
            <Card>
              <CardTitle icon={Activity}>توزیع حالت حرکات</CardTitle>
              <div className="space-y-2">
                {Object.entries(modeDistribution).map(([mode, count]) => {
                  const pct = totalModes > 0 ? (count / totalModes) * 100 : 0;
                  return (
                    <div key={mode} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">{MODE_LABELS_FA[mode] ?? mode}</span>
                        <span className="numeric text-slate-300">{count} ({pct.toFixed(0)}٪)</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Reference comparison */}
          <Card>
            <CardTitle icon={GitCompareArrows}>مقایسه با داده مرجع</CardTitle>
            <ComparisonTable rows={comparisons} />
          </Card>

          {/* Insights */}
          <Card>
            <CardTitle icon={Sparkles}>تحلیل مربی هوشمند</CardTitle>
            <InsightList insights={insights} />
          </Card>

          {/* Sensor health */}
          {health && (
            <Card>
              <CardTitle icon={HeartPulse}>سلامت داده سنسور</CardTitle>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                <div className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">تعداد نمونه</div>
                  <div className="numeric text-slate-100">{health.sampleCount}</div>
                </div>
                <div className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">نرخ نمونه‌برداری تخمینی</div>
                  <div className="numeric text-slate-100">{fmt(health.estimatedRateHz, 0)} Hz</div>
                </div>
                <div className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">افت بسته</div>
                  <div className="numeric text-slate-100">{fmt((health.estimatedPacketLoss ?? 0) * 100, 1)}٪</div>
                </div>
                <div className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">فاصله‌های گم‌شده</div>
                  <div className="numeric text-slate-100">{health.gapCount}</div>
                </div>
                <div className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">اشباع سنسور</div>
                  <div className="numeric text-slate-100">
                    {health.saturated ? (
                      <span className="text-rose-400">بله ({health.saturationCount})</span>
                    ) : (
                      <span className="text-emerald-400">خیر</span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">بزرگ‌ترین وقفه</div>
                  <div className="numeric text-slate-100">{fmt(health.largestGapMs, 0)} ms</div>
                </div>
              </div>
            </Card>
          )}

          {/* Strokes table */}
          <Card className="overflow-hidden p-0">
            <div className="border-b border-white/5 p-5">
              <CardTitle icon={Cpu}>ضربات شناسایی‌شده</CardTitle>
              <p className="text-[11px] text-slate-500">
                طبقه‌بندی حالت حرکت بر اساس نزدیک‌ترین مرکز به داده مرجع؛ برچسب نوع ضربه (فورهند/بک‌هند) در داده مرجع موجود نیست.
              </p>
            </div>
            {session.strokes.length === 0 ? (
              <div className="p-5">
                <EmptyState title="ضربه‌ای شناسایی نشد" description="آستانه تشخیص برای این جلسه برآورده نشد." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-right text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] text-slate-500">
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">حالت</th>
                      <th className="px-4 py-2 font-medium">اطمینان</th>
                      <th className="px-4 py-2 font-medium">مدت (ms)</th>
                      <th className="px-4 py-2 font-medium">اوج شتاب (g)</th>
                      <th className="px-4 py-2 font-medium">اوج زاویه (dps)</th>
                      <th className="px-4 py-2 font-medium">jerk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {session.strokes.map((s) => (
                      <tr key={s.id} className="text-slate-300">
                        <td className="px-4 py-2 numeric">{s.strokeIndex + 1}</td>
                        <td className="px-4 py-2 text-xs">{MODE_LABELS_FA[s.strokeType] ?? s.strokeType}</td>
                        <td className="px-4 py-2 numeric">{fmt(s.confidence * 100, 0)}٪</td>
                        <td className="px-4 py-2 numeric">{fmt(s.durationMs, 0)}</td>
                        <td className="px-4 py-2 numeric">{fmt(s.peakAccelG)}</td>
                        <td className="px-4 py-2 numeric">{fmt(s.peakGyroDps, 1)}</td>
                        <td className="px-4 py-2 numeric">{fmt(s.jerk, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
