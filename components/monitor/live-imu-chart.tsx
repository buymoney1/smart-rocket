"use client";

import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

export interface ImuChartPoint {
  t: number;
  a: number;
  g: number;
}

/**
 * Rolling live IMU chart: total acceleration magnitude (g) and angular-velocity
 * magnitude (deg/s) on twin axes. Points are already down-sampled by the parent.
 */
export function LiveImuChart({ data }: { data: ImuChartPoint[] }) {
  if (data.length < 2) {
    return (
      <div className="flex h-48 items-center justify-center text-xs text-slate-500">
        در انتظار داده سنسور برای رسم نمودار…
      </div>
    );
  }

  return (
    <div className="h-48 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis
            dataKey="t"
            stroke="#64748b"
            fontSize={10}
            tickFormatter={(v) => `${Math.round(Number(v))}ms`}
          />
          <YAxis yAxisId="a" stroke="#34d399" fontSize={10} width={34} />
          <YAxis yAxisId="g" orientation="right" stroke="#fbbf24" fontSize={10} width={40} />
          <Tooltip
            contentStyle={{
              background: "#0f172a",
              border: "1px solid #1e293b",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelStyle={{ color: "#cbd5e1" }}
            formatter={(value, name) => {
              const n = Number(value);
              return name === "شتاب (g)" ? `${n.toFixed(2)} g` : `${n.toFixed(0)} dps`;
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Line
            yAxisId="a"
            type="monotone"
            dataKey="a"
            name="شتاب (g)"
            stroke="#34d399"
            strokeWidth={1.6}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="g"
            type="monotone"
            dataKey="g"
            name="زاویه‌ای (dps)"
            stroke="#fbbf24"
            strokeWidth={1.6}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
