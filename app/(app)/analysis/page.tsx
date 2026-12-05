import Link from "next/link";
import { Activity, Gauge, Target, ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { getDashboardStats } from "@/lib/sessions/service";
import { Card, CardTitle, ScoreRing, ScoreBar, EmptyState, Stat } from "@/components/ui/primitives";
import { SkillRadar } from "@/components/charts/skill-radar";
import { MODE_LABELS_FA } from "@/lib/display";
import { fmt } from "@/lib/utils";

interface ScoreDetails {
  aggregate?: { peakAccelG: number; meanAccelG: number; peakGyroDps: number; meanGyroDps: number };
  modeDistribution?: Record<string, number>;
}

export default async function AnalysisPage() {
  const user = await requireUser();
  const stats = await getDashboardStats(user.id);
  const session = stats.lastSession;
  const score = session?.scores?.[0] ?? null;
  const details = (score?.details as ScoreDetails | null) ?? null;

  if (!session || !score) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-100">تحلیل عملکرد</h1>
        <EmptyState
          icon={Activity}
          title="هنوز جلسه‌ای برای تحلیل نیست"
          description="پس از ثبت و پردازش اولین جلسه، تحلیل عملکرد شما اینجا نمایش داده می‌شود."
          action={
            <Link href="/monitor" className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
              شروع تمرین
            </Link>
          }
        />
      </div>
    );
  }

  const radar = [
    { subject: "ثبات حرکت", value: score.movementConsistency ?? NaN },
    { subject: "کنترل شتاب", value: score.accelerationControl ?? NaN },
    { subject: "پایداری", value: score.motionStability ?? NaN },
    { subject: "تکرارپذیری", value: score.repeatability ?? NaN },
    { subject: "کنترل ضربه", value: score.swingControl ?? NaN },
  ];

  const modeDist = details?.modeDistribution ?? {};
  const totalModes = Object.values(modeDist).reduce((a, b) => a + b, 0);
  const agg = details?.aggregate;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">تحلیل عملکرد</h1>
          <p className="mt-1 text-sm text-slate-400">بر اساس آخرین جلسه تکمیل‌شده</p>
        </div>
        <Link
          href={`/sessions/${session.id}`}
          className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"
        >
          جزئیات کامل جلسه
          <ArrowLeft className="size-4" />
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center gap-3">
          <ScoreRing value={score.overall ?? null} />
          <div className="text-center text-[11px] text-slate-500">امتیاز کلی عملکرد</div>
        </Card>
        <Card className="lg:col-span-2">
          <CardTitle icon={Gauge}>پروفایل مهارت</CardTitle>
          <SkillRadar data={radar} />
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="اوج شتاب" value={`${fmt(agg?.peakAccelG)} g`} icon={Activity} />
        <Stat label="میانگین شتاب" value={`${fmt(agg?.meanAccelG)} g`} icon={Activity} />
        <Stat label="اوج سرعت زاویه‌ای" value={`${fmt(agg?.peakGyroDps, 1)} dps`} icon={Target} />
        <Stat label="میانگین سرعت زاویه‌ای" value={`${fmt(agg?.meanGyroDps, 1)} dps`} icon={Target} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={Gauge}>اجزای امتیاز</CardTitle>
          <div className="space-y-3">
            <ScoreBar label="ثبات حرکت" value={score.movementConsistency ?? null} />
            <ScoreBar label="کنترل شتاب" value={score.accelerationControl ?? null} />
            <ScoreBar label="پایداری حرکت" value={score.motionStability ?? null} />
            <ScoreBar label="تکرارپذیری" value={score.repeatability ?? null} />
            <ScoreBar label="کنترل ضربه" value={score.swingControl ?? null} />
            <div className="border-t border-white/5 pt-3">
              <ScoreBar label="فورهند (نیازمند مدل برچسب نوع ضربه)" value={score.forehand ?? null} />
              <ScoreBar label="بک‌هند (نیازمند مدل برچسب نوع ضربه)" value={score.backhand ?? null} />
              <ScoreBar label="سرویس (نیازمند مدل برچسب نوع ضربه)" value={score.serve ?? null} />
            </div>
          </div>
        </Card>

        <Card>
          <CardTitle icon={Activity}>توزیع حالت حرکات</CardTitle>
          {totalModes === 0 ? (
            <EmptyState title="داده توزیع موجود نیست" />
          ) : (
            <div className="space-y-3">
              {Object.entries(modeDist).map(([mode, count]) => {
                const pct = (count / totalModes) * 100;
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
          )}
        </Card>
      </div>
    </div>
  );
}
