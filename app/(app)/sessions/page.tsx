import Link from "next/link";
import { ListChecks, Plus, Calendar, Activity } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { listSessions } from "@/lib/sessions/service";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { SESSION_STATUS_FA } from "@/lib/display";
import { formatDate, formatDuration } from "@/lib/utils";

export default async function SessionsPage() {
  const user = await requireUser();
  const sessions = await listSessions(user.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">جلسات تمرین</h1>
          <p className="mt-1 text-sm text-slate-400">تاریخچه کامل جلسات شما</p>
        </div>
        <Link
          href="/monitor"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          <Plus className="size-4" />
          تمرین جدید
        </Link>
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="هنوز جلسه‌ای ثبت نشده است"
          description="با اتصال راکت و شروع تمرین، اولین جلسه خود را بسازید."
          action={
            <Link href="/monitor" className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
              رفتن به مانیتور زنده
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="divide-y divide-white/5">
            {sessions.map((s) => {
              const score = s.scores[0]?.overall ?? null;
              return (
                <Link
                  key={s.id}
                  href={`/sessions/${s.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-slate-800/60 text-emerald-400">
                      <Activity className="size-5" />
                    </span>
                    <div>
                      <div className="text-sm font-medium text-slate-200">
                        جلسه {formatDate(s.createdAt)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                        <Calendar className="size-3" />
                        {formatDuration(s.durationSec)} • {s.strokeCount} ضربه • {s.sampleCount} نمونه
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={s.status === "COMPLETED" ? "emerald" : "amber"}>
                      {SESSION_STATUS_FA[s.status] ?? s.status}
                    </Badge>
                    <div className="w-16 text-left">
                      <div className="text-[10px] text-slate-500">امتیاز</div>
                      <div className="numeric text-sm font-bold text-slate-100">
                        {score === null ? "—" : score.toFixed(0)}
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
