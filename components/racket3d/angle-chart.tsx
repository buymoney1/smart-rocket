"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

export interface AnglePoint {
  t: number;
  roll: number;
  pitch: number;
}

export function AngleChart({ data }: { data: AnglePoint[] }) {
  if (data.length < 2) {
    return (
      <div className="flex h-52 items-center justify-center text-xs text-slate-500">
        داده زاویه‌ای برای رسم نمودار موجود نیست
      </div>
    );
  }

  return (
    <div className="h-52 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="t" stroke="#64748b" fontSize={10} tickFormatter={(v) => `${Math.round(Number(v))}ms`} />
          <YAxis stroke="#64748b" fontSize={10} domain={["auto", "auto"]} />
          <Tooltip
            contentStyle={{
              background: "#0f172a",
              border: "1px solid #1e293b",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelStyle={{ color: "#cbd5e1" }}
            formatter={(v) => `${Number(v).toFixed(1)}°`}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Line type="monotone" dataKey="roll" name="Roll" stroke="#22c55e" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="pitch" name="Pitch" stroke="#f59e0b" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
