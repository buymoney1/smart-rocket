import { METRIC_LABELS_FA, type MetricKey } from "@/lib/benchmark/reference";
import type { ComparisonStatus, MetricComparison } from "@/lib/benchmark/comparison";
import { Badge } from "@/components/ui/primitives";

const STATUS_FA: Record<ComparisonStatus, { label: string; tone: "emerald" | "sky" | "slate" | "rose" }> = {
  VALID: { label: "معتبر", tone: "emerald" },
  ESTIMATED: { label: "تخمینی", tone: "sky" },
  INSUFFICIENT_DATA: { label: "داده ناکافی", tone: "slate" },
  NOT_COMPATIBLE: { label: "ناسازگار", tone: "rose" },
};

function num(v: number | null, suffix = "", dp = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${v.toFixed(dp)}${suffix}`;
}

export function ComparisonTable({ rows }: { rows: MetricComparison[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-right text-sm">
        <thead>
          <tr className="border-b border-white/10 text-[11px] text-slate-500">
            <th className="py-2 font-medium">شاخص</th>
            <th className="py-2 font-medium">شما</th>
            <th className="py-2 font-medium">میانگین مرجع</th>
            <th className="py-2 font-medium">اختلاف٪</th>
            <th className="py-2 font-medium">z</th>
            <th className="py-2 font-medium">صدک</th>
            <th className="py-2 font-medium">وضعیت</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((r) => {
            const unit = r.metric.includes("Gyro") ? " dps" : " g";
            const status = STATUS_FA[r.status];
            return (
              <tr key={r.metric} className="text-slate-300">
                <td className="py-2 text-xs">{METRIC_LABELS_FA[r.metric as MetricKey]}</td>
                <td className="py-2 numeric font-mono text-slate-100">{num(r.playerValue, unit)}</td>
                <td className="py-2 numeric font-mono text-slate-400">{num(r.referenceMean, unit)}</td>
                <td className="py-2 numeric font-mono">{r.percentageDifference === null ? "—" : `${r.percentageDifference}٪`}</td>
                <td className="py-2 numeric font-mono">{num(r.zScore, "", 1)}</td>
                <td className="py-2 numeric font-mono">{num(r.percentile, "", 0)}</td>
                <td className="py-2">
                  <Badge tone={status.tone}>{status.label}</Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-[11px] text-slate-600">
        توجه: بیشتر بودن یک شاخص الزاماً به معنای عملکرد بهتر نیست. مقایسه‌ها به دلیل تفاوت سخت‌افزار با مطالعه مرجع «تخمینی» علامت‌گذاری شده‌اند.
      </p>
    </div>
  );
}
