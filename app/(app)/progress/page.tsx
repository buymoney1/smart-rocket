import Link from "next/link";
import { TrendingUp, Trophy, Calendar, Activity } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { getDashboardStats } from "@/lib/sessions/service";
import { Card, CardTitle, EmptyState, Stat } from "@/components/ui/primitives";
import { TrendChart } from "@/components/charts/trend-chart";
import { formatDate, formatDuration } from "@/lib/utils";

export default async function ProgressPage() {
  const user = await requireUser();

  const [stats, scored] = await Promise.all([
    getDashboardStats(user.id),
    prisma.performanceScore.findMany({
      where: { userId: user.id, overall: { not: null } },
      orderBy: { createdAt: "asc" },
      take: 60,
      include: { session: { select: { createdAt: true } } },
    }),
  ]);

  const trend = scored.map((s) => ({
    label: new Date(s.createdAt).toLocaleDateString("fa-IR", { month: "2-digit", day: "2-digit" }),
    value: s.overall ?? 0,
  }));

  const best = scored.reduce<typeof scored[number] | null>(
    (acc, s) => (acc === null || (s.overall ?? 0) > (acc.overall ?? 0) ? s : acc),
    null
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">پیشرفت من</h1>
          <p className="mt-1 text-sm text-slate-400">روند عملکرد و رکوردهای شخصی شما</p>
        </div>
        <Link
          href="/sessions"
          className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"
        >
          <Calendar className="size-4" />
          همه جلسات
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="جلسات تکمیل‌شده" value={stats.sessionCount} icon={Calendar} />
        <Stat label="کل ضربات" value={stats.totalStrokes} icon={Activity} />
        <Stat label="زمان کل تمرین" value={formatDuration(stats.totalDurationSec)} icon={TrendingUp} />
        <Stat
          label="بهترین امتیاز"
          value={best?.overall ? best.overall.toFixed(0) : "—"}
          icon={Trophy}
          tone="amber"
        />
      </div>

      {scored.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="داده‌ای برای نمایش روند نیست"
          description="با ثبت جلسات بیشتر، نمودار پیشرفت شما اینجا ساخته می‌شود."
        />
      ) : (
        <>
          <Card>
            <CardTitle icon={TrendingUp}>روند امتیاز کلی</CardTitle>
            <TrendChart data={trend} />
          </Card>

          <Card>
            <CardTitle icon={Trophy}>رکوردهای شخصی</CardTitle>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "ثبات حرکت", value: best?.movementConsistency ?? null },
                { label: "کنترل شتاب", value: best?.accelerationControl ?? null },
                { label: "پایداری حرکت", value: best?.motionStability ?? null },
                { label: "تکرارپذیری", value: best?.repeatability ?? null },
              ].map((r) => (
                <div key={r.label} className="rounded-xl bg-slate-800/40 p-3">
                  <div className="text-[11px] text-slate-500">{r.label}</div>
                  <div className="numeric text-xl font-bold text-emerald-400">
                    {r.value === null || r.value === undefined ? "—" : r.value.toFixed(0)}
                  </div>
                </div>
              ))}
            </div>
            {best && (
              <p className="mt-3 text-[11px] text-slate-500">
                بهترین جلسه: {formatDate(best.createdAt)}
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
