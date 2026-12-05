import Link from "next/link";
import {
  Activity,
  Radio,
  ListChecks,
  Trophy,
  Timer,
  Sparkles,
  Bluetooth,
  ArrowLeft,
  Target,
} from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { getDashboardStats, listDevices } from "@/lib/sessions/service";
import { Card, CardTitle, Stat, Badge, EmptyState, ScoreRing, ScoreBar } from "@/components/ui/primitives";
import { TrendChart } from "@/components/charts/trend-chart";
import { formatDate, formatDuration } from "@/lib/utils";

export default async function DashboardPage() {
  const user = await requireUser();
  const [stats, devices, insights] = await Promise.all([
    getDashboardStats(user.id),
    listDevices(user.id),
    prisma.coachingInsight.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
  ]);

  const lastScore = stats.lastSession?.scores?.[0] ?? null;
  const trend = stats.recentScores.map((s, i) => ({
    label: String(i + 1),
    value: s.overall ?? 0,
  }));

  if (stats.sessionCount === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">سلام {user.name} 👋</h1>
          <p className="mt-1 text-sm text-slate-400">به TTSwing خوش آمدید. بیایید اولین تمرین هوشمند شما را شروع کنیم.</p>
        </div>

        <Card>
          <CardTitle icon={Radio}>شروع سریع</CardTitle>
          <ol className="space-y-3 text-sm text-slate-300">
            {[
              { t: "راکت هوشمند را روشن و آماده اتصال کنید." },
              { t: "از صفحه «مانیتور زنده» راکت را با بلوتوث متصل کنید." },
              { t: "دکمه «شروع ثبت» را بزنید و تمرین کنید." },
              { t: "پس از پایان، تحلیل و مقایسه با داده مرجع را ببینید." },
            ].map((step, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-400">
                  {i + 1}
                </span>
                <span>{step.t}</span>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/monitor"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Bluetooth className="size-4" />
              اتصال راکت و شروع تمرین
            </Link>
            <Link
              href="/profile"
              className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"
            >
              تکمیل پروفایل
            </Link>
          </div>
        </Card>

        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="تعداد دستگاه‌ها" value={devices.length} icon={Bluetooth} />
          <Stat label="جلسات تکمیل‌شده" value={0} icon={ListChecks} />
          <Stat label="کل ضربات" value={0} icon={Activity} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">سلام {user.name} 👋</h1>
          <p className="mt-1 text-sm text-slate-400">خلاصه‌ای از عملکرد و پیشرفت شما</p>
        </div>
        <Link
          href="/monitor"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          <Radio className="size-4" />
          تمرین جدید
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="جلسات تکمیل‌شده" value={stats.sessionCount} icon={ListChecks} />
        <Stat label="کل ضربات ثبت‌شده" value={stats.totalStrokes} icon={Activity} />
        <Stat label="زمان کل تمرین" value={formatDuration(stats.totalDurationSec)} icon={Timer} />
        <Stat
          label="بهترین امتیاز"
          value={stats.bestScore === null ? "—" : stats.bestScore.toFixed(0)}
          icon={Trophy}
          tone="amber"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardTitle icon={Target}>آخرین جلسه</CardTitle>
          {stats.lastSession ? (
            <div className="flex flex-col items-center gap-3">
              <ScoreRing value={lastScore?.overall ?? null} />
              <div className="text-center">
                <div className="text-xs text-slate-500">امتیاز کلی</div>
                <Link
                  href={`/sessions/${stats.lastSession.id}`}
                  className="mt-1 inline-flex items-center gap-1 text-sm text-emerald-400 hover:underline"
                >
                  مشاهده جزئیات
                  <ArrowLeft className="size-3.5" />
                </Link>
              </div>
              <div className="w-full space-y-3 pt-2">
                <ScoreBar label="ثبات حرکت" value={lastScore?.movementConsistency ?? null} />
                <ScoreBar label="کنترل شتاب" value={lastScore?.accelerationControl ?? null} />
                <ScoreBar label="پایداری حرکت" value={lastScore?.motionStability ?? null} />
              </div>
            </div>
          ) : (
            <EmptyState title="جلسه‌ای یافت نشد" />
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle icon={Activity}>روند امتیاز کلی</CardTitle>
          <TrendChart data={trend} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={Bluetooth} action={<Badge tone="sky">{devices.length} دستگاه</Badge>}>
            دستگاه‌های متصل
          </CardTitle>
          {devices.length === 0 ? (
            <EmptyState
              icon={Bluetooth}
              title="دستگاهی ثبت نشده"
              description="از صفحه مانیتور زنده راکت را متصل کنید."
            />
          ) : (
            <ul className="space-y-2">
              {devices.slice(0, 4).map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between rounded-xl border border-white/5 bg-slate-800/30 px-3 py-2 text-sm"
                >
                  <span className="text-slate-200">{d.name}</span>
                  <Badge tone={d.status === "CONNECTED" ? "emerald" : "slate"}>{d.status === "CONNECTED" ? "متصل" : "قطع"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle icon={Sparkles} action={<Link href="/coach" className="text-xs text-emerald-400 hover:underline">همه</Link>}>
            پیشنهادهای مربی
          </CardTitle>
          {insights.length === 0 ? (
            <EmptyState icon={Sparkles} title="هنوز پیشنهادی نیست" description="پس از ثبت جلسه، تحلیل مربی ساخته می‌شود." />
          ) : (
            <ul className="space-y-2">
              {insights.map((i) => (
                <li key={i.id} className="rounded-xl border border-white/5 bg-slate-800/30 p-3">
                  <div className="flex items-center gap-2">
                    <Badge tone={i.kind === "STRENGTH" ? "emerald" : i.kind === "WEAKNESS" ? "rose" : "amber"}>
                      {i.kind === "STRENGTH" ? "قوت" : i.kind === "WEAKNESS" ? "ضعف" : "پیشنهاد"}
                    </Badge>
                    <span className="text-xs font-medium text-slate-200">{i.title}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{i.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="text-center text-[11px] text-slate-600">
        آخرین به‌روزرسانی: {formatDate(new Date())}
      </p>
    </div>
  );
}
