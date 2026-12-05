"use client";

import { Crosshair, Info, GitCompareArrows } from "lucide-react";
import { Card, CardTitle, Badge } from "@/components/ui/primitives";
import type { LiveStrokeAnalysis } from "@/lib/motion/types";
import {
  compareToTechniqueReference,
  type AxisDifference,
  type ReferenceComparison,
} from "@/lib/motion/technique-reference";

function statusTone(comparison: ReferenceComparison): "emerald" | "amber" | "rose" {
  if (comparison.status === "WITHIN_TARGET") return "emerald";
  if (comparison.status === "DEVIATING") return "amber";
  return "rose";
}

const STATUS_FA: Record<ReferenceComparison["status"], string> = {
  WITHIN_TARGET: "مطابق الگو",
  DEVIATING: "دارای انحراف",
  REFERENCE_UNAVAILABLE: "مرجع در دسترس نیست",
};

/** Signed degrees, e.g. +12.3° / -7.0°. */
function signed(v: number): string {
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}°`;
}

/**
 * Per-axis visual gauge: shows the acceptable band around the target and a marker
 * at the player's actual value.
 */
function AxisGauge({ diff }: { diff: AxisDifference }) {
  const span = Math.max(diff.tolerance * 2.5, 10);
  const domainMin = diff.target - span;
  const domainMax = diff.target + span;
  const pct = (v: number) => ((v - domainMin) / (domainMax - domainMin)) * 100;

  const bandLeft = pct(diff.target - diff.tolerance);
  const bandRight = pct(diff.target + diff.tolerance);
  const markerPct = Math.max(0, Math.min(100, pct(diff.actual)));
  const targetPct = Math.max(0, Math.min(100, pct(diff.target)));

  return (
    <div className="mt-1.5">
      <div className="relative h-3 rounded-full bg-slate-800">
        {/* acceptable band */}
        <div
          className="absolute inset-y-0 rounded-full bg-emerald-500/30"
          style={{ left: `${bandLeft}%`, width: `${Math.max(2, bandRight - bandLeft)}%` }}
        />
        {/* target center */}
        <div
          className="absolute inset-y-0 w-0.5 bg-emerald-400"
          style={{ left: `${targetPct}%` }}
        />
        {/* actual marker */}
        <div
          className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-950 ${
            diff.within ? "bg-emerald-400" : "bg-rose-400"
          }`}
          style={{ left: `${markerPct}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500" dir="ltr">
        <span>{Math.round(domainMin)}°</span>
        <span>محدودهٔ مجاز ±{diff.tolerance}°</span>
        <span>{Math.round(domainMax)}°</span>
      </div>
    </div>
  );
}

function AxisRow({ diff, label }: { diff: AxisDifference; label: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-slate-800/30 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <Badge tone={diff.within ? "emerald" : "rose"}>{signed(diff.difference)}</Badge>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px] numeric text-slate-400" dir="ltr">
        <span>
          فعلی <span className="text-slate-100">{diff.actual.toFixed(1)}°</span>
        </span>
        <span>
          مرجع <span className="text-sky-300">{diff.target.toFixed(1)}°</span>
        </span>
      </div>
      <AxisGauge diff={diff} />
    </div>
  );
}

/**
 * Side-by-side numeric + visual comparison of the player's impact-frame racket
 * angle vs the coaching-standard reference for the detected stroke type. The
 * reference racket itself is rendered in the 3D viewport when available.
 */
export function ReferenceComparisonPanel({ analysis }: { analysis: LiveStrokeAnalysis | null }) {
  if (!analysis) {
    return (
      <Card>
        <CardTitle icon={GitCompareArrows}>مقایسه با راکت مرجع</CardTitle>
        <p className="py-6 text-center text-xs text-slate-500">
          پس از تشخیص اولین ضربه، راکت مرجع متناسب با نوع ضربه در صحنهٔ سه‌بعدی نمایش داده می‌شود.
        </p>
      </Card>
    );
  }

  const comparison = compareToTechniqueReference({
    strokeType: analysis.classification.type,
    impactRollDeg: analysis.kinematics.impactRollDeg,
    impactPitchDeg: analysis.kinematics.impactPitchDeg,
    netYawDeg: analysis.kinematics.integratedYawDeg,
  });

  if (comparison.status === "REFERENCE_UNAVAILABLE") {
    return (
      <Card>
        <CardTitle
          icon={GitCompareArrows}
          action={<Badge tone="rose">{STATUS_FA.REFERENCE_UNAVAILABLE}</Badge>}
        >
          مقایسه با راکت مرجع
        </CardTitle>
        <p className="rounded-xl border border-white/5 bg-slate-800/30 p-3 text-[11px] leading-6 text-slate-400">
          {comparison.note} برای این نوع ضربه، الگوی فنی معتبری تعریف نشده است؛ از تولید زاویهٔ
          مرجع ساختگی خودداری می‌شود.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <CardTitle
        icon={GitCompareArrows}
        action={<Badge tone={statusTone(comparison)}>{STATUS_FA[comparison.status]}</Badge>}
      >
        مقایسه با راکت مرجع — {comparison.reference.labelFa}
      </CardTitle>

      <div className="grid gap-3 sm:grid-cols-2">
        {comparison.roll && <AxisRow diff={comparison.roll} label="Roll (شیب جانبی صفحه)" />}
        {comparison.pitch && <AxisRow diff={comparison.pitch} label="Pitch (باز/بسته بودن صفحه)" />}
      </div>

      {comparison.netYaw && (
        <div className="mt-3 rounded-xl border border-white/5 bg-slate-800/30 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">چرخش افقی خالص (Yaw نسبی)</span>
            <Badge tone={comparison.netYaw.within ? "emerald" : "amber"}>
              {Math.round(comparison.netYaw.actual)}°
            </Badge>
          </div>
          <div className="mt-1 text-[11px] numeric text-slate-400" dir="ltr">
            محدودهٔ مرجع: {comparison.netYaw.refMin}° تا {comparison.netYaw.refMax}°
          </div>
        </div>
      )}

      <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-slate-400">
        <Crosshair className="mt-0.5 size-3.5 shrink-0 text-sky-400" />
        {comparison.reference.rationale}
      </p>

      <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
        <Badge tone="sky">Coaching Standard</Badge>
        <span>اطمینان الگو {Math.round(comparison.confidence * 100)}٪</span>
      </div>

      <ul className="mt-2 space-y-1">
        {comparison.reference.caveats.map((c, i) => (
          <li key={i} className="flex items-start gap-1.5 text-[10px] leading-4 text-slate-500">
            <Info className="mt-0.5 size-3 shrink-0" />
            {c}
          </li>
        ))}
      </ul>
    </Card>
  );
}
