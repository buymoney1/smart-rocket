"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Bluetooth, Trash2, Loader2, Cpu } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui/primitives";

export interface DeviceRow {
  id: string;
  deviceId: string;
  name: string;
  model: string | null;
  status: string;
  sensorModel: string | null;
  samplingRateHz: number | null;
}

export function DeviceManager({ initial }: { initial: DeviceRow[] }) {
  const [devices, setDevices] = useState<DeviceRow[]>(initial);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function remove(id: string) {
    if (!confirm("این دستگاه از حساب شما حذف شود؟ داده‌های جلسات قبلی حفظ می‌شوند.")) return;
    setPendingId(id);
    try {
      const res = await fetch(`/api/devices/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "حذف دستگاه ناموفق بود");
      }
      startTransition(() => setDevices((prev) => prev.filter((d) => d.id !== id)));
      toast.success("دستگاه حذف شد");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در حذف دستگاه");
    } finally {
      setPendingId(null);
    }
  }

  if (devices.length === 0) {
    return (
      <EmptyState
        icon={Bluetooth}
        title="دستگاهی متصل نیست"
        description="از صفحه «مانیتور زنده» راکت هوشمند خود را با بلوتوث متصل کنید."
      />
    );
  }

  return (
    <ul className="space-y-2">
      {devices.map((d) => (
        <li
          key={d.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/5 bg-slate-800/30 px-3 py-3"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-slate-900/60 text-emerald-400">
              <Cpu className="size-4" />
            </span>
            <div>
              <div className="text-sm font-medium text-slate-200">{d.name}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span dir="ltr">{d.deviceId}</span>
                {d.model && <span>• {d.model}</span>}
                {d.samplingRateHz && <span>• {d.samplingRateHz} Hz</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={d.status === "CONNECTED" ? "emerald" : "slate"}>
              {d.status === "CONNECTED" ? "متصل" : "قطع"}
            </Badge>
            <button
              type="button"
              onClick={() => remove(d.id)}
              disabled={pendingId === d.id}
              className="flex size-8 items-center justify-center rounded-lg text-rose-400 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
              aria-label="حذف دستگاه"
            >
              {pendingId === d.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
