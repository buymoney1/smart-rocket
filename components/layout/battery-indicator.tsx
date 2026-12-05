"use client";

import {
  Battery,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { batteryLevel, type BatteryState } from "@/lib/battery";

/**
 * Header battery indicator for the smart racket.
 *
 * Renders real telemetry only. On disconnect the last reading is shown with a
 * "ستاره کهنه" (Stale) marker — it is never presented as a live charge. When the
 * firmware does not provide a battery measurement the indicator shows "نامشخص"
 * with an explanatory tooltip. It never displays fabricated numbers.
 */
export function BatteryIndicator({ battery }: { battery: BatteryState }) {
  if (battery.status === "disconnected") {
    return (
      <div
        className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900/40 px-2 py-1 text-slate-500"
        title="راکت متصل نیست"
      >
        <Battery className="size-4" />
        <span className="text-[11px] font-medium">قطع</span>
      </div>
    );
  }

  if (battery.status === "unavailable") {
    return (
      <div
        className="flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-amber-300"
        title="سنسور باتری در فرم‌ور فعال/پیکربندی نشده است؛ مقدار ساختگی نمایش داده نمی‌شود."
      >
        <BatteryWarning className="size-4" />
        <span className="text-[11px] font-medium">نامشخص</span>
      </div>
    );
  }

  const level = batteryLevel(battery.percent);
  const stale = battery.status === "stale";
  const charging = battery.charging;

  const tone = charging
    ? "text-sky-300"
    : level === "critical"
      ? "text-rose-400"
      : level === "low"
        ? "text-amber-300"
        : "text-emerald-300";

  const border = charging
    ? "border-sky-500/30 bg-sky-500/10"
    : level === "critical"
      ? "border-rose-500/30 bg-rose-500/10"
      : level === "low"
        ? "border-amber-500/30 bg-amber-500/10"
        : "border-emerald-500/30 bg-emerald-500/10";

  const Icon = charging
    ? BatteryCharging
    : level === "critical"
      ? BatteryWarning
      : level === "low"
        ? BatteryLow
        : battery.percent >= 85
          ? BatteryFull
          : BatteryMedium;

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 rounded-lg border px-2 py-1",
        border,
        stale && "opacity-70"
      )}
      title={
        stale
          ? "آخرین مقدار ثبت‌شده است؛ راکت اکنون متصل نیست (کهنه)."
          : `باتری راکت — ${battery.millivolts} میلی‌ولت`
      }
    >
      <Icon className={cn("size-4", tone)} />
      <span className={cn("numeric text-[11px] font-semibold", tone)} dir="ltr">
        {battery.percent}%
      </span>
      <span className="hidden text-[10px] text-slate-500 sm:inline" dir="ltr">
        {(battery.millivolts / 1000).toFixed(2)}V
      </span>
      {stale && (
        <span className="rounded bg-slate-700/60 px-1 text-[9px] font-medium text-slate-300">
          کهنه
        </span>
      )}
      {charging && !stale && (
        <span className="text-[9px] font-medium text-sky-300">شارژ</span>
      )}
    </div>
  );
}
