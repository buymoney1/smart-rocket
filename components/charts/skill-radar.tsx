"use client";

import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
} from "recharts";

export function SkillRadar({ data }: { data: { subject: string; value: number }[] }) {
  const filtered = data.filter((d) => Number.isFinite(d.value));
  if (filtered.length < 3) {
    return (
      <div className="flex h-56 items-center justify-center text-xs text-slate-500">
        برای نمودار مهارت حداقل سه شاخص معتبر لازم است
      </div>
    );
  }

  return (
    <div className="h-60 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={filtered} outerRadius="70%">
          <PolarGrid stroke="#1e293b" />
          <PolarAngleAxis dataKey="subject" tick={{ fill: "#94a3b8", fontSize: 10 }} />
          <Radar dataKey="value" stroke="#10b981" fill="#10b981" fillOpacity={0.35} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
