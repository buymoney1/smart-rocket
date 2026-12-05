import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-white/10 bg-slate-900/50 backdrop-blur-sm p-5 shadow-lg shadow-black/20",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  icon: Icon,
  children,
  action,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
        {Icon && <Icon className="size-4 text-emerald-400" />}
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "emerald" | "amber" | "rose";
}) {
  const toneClass = {
    default: "text-slate-100",
    emerald: "text-emerald-400",
    amber: "text-amber-400",
    rose: "text-rose-400",
  }[tone];

  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400">{label}</span>
        {Icon && <Icon className="size-4 text-slate-500" />}
      </div>
      <div className={cn("text-2xl font-bold numeric", toneClass)}>{value}</div>
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </Card>
  );
}

export function Badge({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: "slate" | "emerald" | "amber" | "rose" | "sky";
}) {
  const tones = {
    slate: "bg-slate-700/40 text-slate-300 border-slate-600/40",
    emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    rose: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    sky: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  }[tone];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", tones)}>
      {children}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 bg-slate-900/30 py-14 text-center">
      {Icon && <Icon className="size-10 text-slate-600" />}
      <div className="text-sm font-medium text-slate-300">{title}</div>
      {description && <div className="max-w-md text-xs text-slate-500">{description}</div>}
      {action}
    </div>
  );
}

export function ScoreBar({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="numeric text-slate-200">{value === null ? "داده ناکافی" : value.toFixed(0)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            value === null
              ? "bg-slate-700"
              : value >= 70
                ? "bg-emerald-500"
                : value >= 50
                  ? "bg-amber-500"
                  : "bg-rose-500"
          )}
          style={{ width: `${value === null ? 0 : Math.max(2, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function ScoreRing({ value }: { value: number | null }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct / 100);
  const color = value === null ? "#475569" : pct >= 70 ? "#10b981" : pct >= 50 ? "#f59e0b" : "#f43f5e";

  return (
    <div className="relative size-28">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#1e293b" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold numeric" style={{ color }}>
          {value === null ? "—" : value.toFixed(0)}
        </span>
        <span className="text-[10px] text-slate-500">از ۱۰۰</span>
      </div>
    </div>
  );
}
