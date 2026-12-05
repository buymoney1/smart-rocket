import Link from "next/link";
import { Sparkles, TrendingUp, AlertTriangle, Lightbulb } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { InsightList } from "@/components/analysis/insight-list";
import { formatDate } from "@/lib/utils";
import type { Insight } from "@/lib/coaching/insights";

export default async function CoachPage() {
  const user = await requireUser();

  // Latest session that produced insights — the coach page focuses on the most
  // recent actionable analysis.
  const latest = await prisma.trainingSession.findFirst({
    where: { userId: user.id, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    include: { insights: { orderBy: { createdAt: "asc" } } },
  });

  if (!latest || latest.insights.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-100">مربی هوشمند</h1>
        <EmptyState
          icon={Sparkles}
          title="هنوز تحلیلی برای مربی وجود ندارد"
          description="پس از ثبت جلسه تمرین، مربی هوشمند نقاط قوت، ضعف و تمرین‌های اصلاحی را بر اساس داده واقعی شما ارائه می‌کند."
          action={
            <Link href="/monitor" className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
              شروع تمرین
            </Link>
          }
        />
      </div>
    );
  }

  const insights: Insight[] = latest.insights.map((i) => ({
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

  const strengths = insights.filter((i) => i.kind === "STRENGTH");
  const weaknesses = insights.filter((i) => i.kind === "WEAKNESS");
  const recommendations = insights.filter((i) => i.kind === "RECOMMENDATION");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">مربی هوشمند</h1>
          <p className="mt-1 text-sm text-slate-400">
            تحلیل جلسه {formatDate(latest.createdAt)} —{" "}
            <Link href={`/sessions/${latest.id}`} className="text-emerald-400 hover:underline">
              مشاهده جلسه
            </Link>
          </p>
        </div>
      </div>

      {strengths.length > 0 && (
        <Card>
          <CardTitle icon={TrendingUp}>نقاط قوت</CardTitle>
          <InsightList insights={strengths} />
        </Card>
      )}

      {weaknesses.length > 0 && (
        <Card>
          <CardTitle icon={AlertTriangle}>نقاط ضعف و تمرین اصلاحی</CardTitle>
          <InsightList insights={weaknesses} />
        </Card>
      )}

      {recommendations.length > 0 && (
        <Card>
          <CardTitle icon={Lightbulb}>پیشنهادها</CardTitle>
          <InsightList insights={recommendations} />
        </Card>
      )}
    </div>
  );
}
