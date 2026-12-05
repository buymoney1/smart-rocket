import Link from "next/link";
import { GitCompareArrows, Database, Info } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { getDashboardStats } from "@/lib/sessions/service";
import { Card, CardTitle, EmptyState, Badge } from "@/components/ui/primitives";
import { ComparisonTable } from "@/components/analysis/comparison-table";
import { ComparisonBar } from "@/components/charts/comparison-chart";
import { REFERENCE_STATS, METRIC_LABELS_FA, type MetricKey } from "@/lib/benchmark/reference";
import type { MetricComparison } from "@/lib/benchmark/comparison";

interface ScoreDetails {
  comparisons?: MetricComparison[];
}

export default async function BenchmarkPage() {
  const user = await requireUser();
  const stats = await getDashboardStats(user.id);
  const session = stats.lastSession;
  const score = session?.scores?.[0] ?? null;
  const details = (score?.details as ScoreDetails | null) ?? null;
  const comparisons = details?.comparisons ?? [];

  const chartData = comparisons
    .filter((c) => c.playerValue !== null && c.referenceMean !== null)
    .map((c) => ({
      metric: METRIC_LABELS_FA[c.metric as MetricKey].replace(/\(.*\)/, "").trim(),
      player: c.playerValue as number,
      reference: c.referenceMean as number,
    }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">مقایسه با داده مرجع</h1>
        <p className="mt-1 text-sm text-slate-400">مقایسه عملکرد شما با داده‌های واقعی مجموعه TTSWING-main</p>
      </div>

      <Card>
        <CardTitle icon={Database} action={<Badge tone="sky">منبع: TTSWING-main</Badge>}>
          مشخصات مجموعه مرجع
        </CardTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-800/40 p-3">
            <div className="text-[11px] text-slate-500">تعداد ردیف داده</div>
            <div className="numeric text-slate-100">{REFERENCE_STATS.datasetInfo.rows.toLocaleString("fa-IR")}</div>
          </div>
          <div className="rounded-xl bg-slate-800/40 p-3">
            <div className="text-[11px] text-slate-500">تعداد بازیکنان</div>
            <div className="numeric text-slate-100">{REFERENCE_STATS.datasetInfo.uniquePlayers.toLocaleString("fa-IR")}</div>
          </div>
          <div className="rounded-xl bg-slate-800/40 p-3">
            <div className="text-[11px] text-slate-500">تاریخ تولید آمار</div>
            <div className="numeric text-slate-100">{new Date(REFERENCE_STATS.generatedAt).toLocaleDateString("fa-IR")}</div>
          </div>
        </div>
        <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-500">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          {REFERENCE_STATS.datasetInfo.note}
        </p>
      </Card>

      {comparisons.length === 0 ? (
        <EmptyState
          icon={GitCompareArrows}
          title="برای مقایسه به یک جلسه پردازش‌شده نیاز است"
          description="پس از ثبت جلسه با حداقل ۵ ضربه، مقایسه آماری با داده مرجع انجام می‌شود."
          action={
            <Link href="/monitor" className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
              شروع تمرین
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardTitle icon={GitCompareArrows}>نمودار مقایسه‌ای</CardTitle>
              <ComparisonBar data={chartData} />
            </Card>
            <Card>
              <CardTitle icon={Info}>راهنما</CardTitle>
              <ul className="space-y-2 text-xs leading-6 text-slate-400">
                <li>وضعیت «تخمینی» یعنی سخت‌افزار و نرخ نمونه‌برداری شما با مطالعه مرجع متفاوت است.</li>
                <li>z-score موقعیت آماری شما نسبت به توزیع مرجع را نشان می‌دهد.</li>
                <li>مقدار بالاتر الزاماً بهتر نیست؛ این مقایسه تنها موقعیت آماری را توصیف می‌کند.</li>
                <li>برای مقایسه معتبر حداقل ۵ ضربه در جلسه لازم است.</li>
              </ul>
            </Card>
          </div>

          <Card>
            <CardTitle icon={GitCompareArrows}>جدول مقایسه تفصیلی</CardTitle>
            <ComparisonTable rows={comparisons} />
          </Card>
        </>
      )}
    </div>
  );
}
