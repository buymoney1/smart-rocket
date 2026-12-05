import { ShieldCheck, Users, Activity, Database, Cpu, HeartPulse } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { Card, CardTitle, Stat, Badge, EmptyState } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";

export default async function AdminPage() {
  await requireAdmin();

  const [
    userCount,
    deviceCount,
    sessionCount,
    strokeCount,
    referenceMeta,
    algoVersions,
    recentSessions,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.racketDevice.count(),
    prisma.trainingSession.count(),
    prisma.detectedStroke.count(),
    prisma.referenceDatasetMeta.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.algorithmVersion.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.trainingSession.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, status: true, sampleCount: true, strokeCount: true, createdAt: true },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
          <ShieldCheck className="size-5" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-slate-100">داشبورد مدیریت</h1>
          <p className="text-sm text-slate-400">نمای کلی سیستم، داده مرجع و وضعیت پردازش</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="کاربران" value={userCount} icon={Users} />
        <Stat label="دستگاه‌ها" value={deviceCount} icon={Cpu} />
        <Stat label="جلسات" value={sessionCount} icon={Activity} />
        <Stat label="کل ضربات" value={strokeCount} icon={HeartPulse} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={Database} action={<Badge tone="sky">{referenceMeta?.version ?? "—"}</Badge>}>
            مجموعه داده مرجع
          </CardTitle>
          {referenceMeta ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between border-b border-white/5 py-1">
                <span className="text-slate-500">نام</span>
                <span className="text-slate-200">{referenceMeta.name}</span>
              </div>
              <div className="flex justify-between border-b border-white/5 py-1">
                <span className="text-slate-500">منبع</span>
                <span className="text-slate-200" dir="ltr">{referenceMeta.source}</span>
              </div>
              <div className="flex justify-between border-b border-white/5 py-1">
                <span className="text-slate-500">تعداد ردیف</span>
                <span className="numeric text-slate-200">{referenceMeta.rowCount.toLocaleString("fa-IR")}</span>
              </div>
              <div className="flex justify-between border-b border-white/5 py-1">
                <span className="text-slate-500">تعداد بازیکن</span>
                <span className="numeric text-slate-200">{referenceMeta.playerCount.toLocaleString("fa-IR")}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">تاریخ تولید</span>
                <span className="text-slate-200">{formatDate(referenceMeta.generatedAt)}</span>
              </div>
            </div>
          ) : (
            <EmptyState title="اطلاعات مرجع ثبت نشده" />
          )}
        </Card>

        <Card>
          <CardTitle icon={Cpu}>نسخه‌های الگوریتم</CardTitle>
          {algoVersions.length === 0 ? (
            <EmptyState title="نسخه‌ای ثبت نشده" />
          ) : (
            <ul className="space-y-2">
              {algoVersions.map((v) => (
                <li key={v.id} className="rounded-xl border border-white/5 bg-slate-800/30 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-200" dir="ltr">{v.version}</span>
                    <span className="text-[11px] text-slate-500">{formatDate(v.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{v.description}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle icon={Activity}>آخرین جلسات سیستم</CardTitle>
        {recentSessions.length === 0 ? (
          <EmptyState title="جلسه‌ای ثبت نشده" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-right text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] text-slate-500">
                  <th className="py-2 font-medium">شناسه</th>
                  <th className="py-2 font-medium">وضعیت</th>
                  <th className="py-2 font-medium">نمونه</th>
                  <th className="py-2 font-medium">ضربه</th>
                  <th className="py-2 font-medium">تاریخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {recentSessions.map((s) => (
                  <tr key={s.id} className="text-slate-300">
                    <td className="py-2 font-mono text-[11px] text-slate-500">{s.id.slice(-8)}</td>
                    <td className="py-2">
                      <Badge tone={s.status === "COMPLETED" ? "emerald" : "amber"}>{s.status}</Badge>
                    </td>
                    <td className="py-2 numeric">{s.sampleCount}</td>
                    <td className="py-2 numeric">{s.strokeCount}</td>
                    <td className="py-2 text-[11px] text-slate-500">{formatDate(s.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
