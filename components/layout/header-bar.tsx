"use client";

import { Bluetooth, BluetoothOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRacket } from "@/components/racket/racket-provider";
import { BatteryIndicator } from "@/components/layout/battery-indicator";

/**
 * Global top bar for the authenticated app.
 *
 * Shows the shared BLE connection state of the racket next to the live battery
 * indicator, so both are visible on every page. The connection itself is owned
 * by `RacketProvider` and is initiated from the Live Monitor / 3D pages (which
 * also attach the IMU packet listener), keeping this bar a pure status display.
 */
export function HeaderBar() {
  const racket = useRacket();

  const connecting = racket.status === "connecting";
  const connected = racket.status === "connected";

  const label = connected
    ? racket.deviceName
    : racket.status === "unsupported"
      ? "مرورگر پشتیبانی نمی‌کند"
      : connecting
        ? "در حال اتصال…"
        : racket.status === "error"
          ? "خطای اتصال"
          : "راکت متصل نیست";

  const dot = connected
    ? "bg-emerald-400"
    : connecting
      ? "bg-amber-400 animate-pulse"
      : racket.status === "error"
        ? "bg-rose-400"
        : "bg-slate-500";

  const StatusIcon = connecting ? Loader2 : connected ? Bluetooth : BluetoothOff;

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/80 px-4 py-2.5 backdrop-blur-md md:px-8">
      <div className="flex min-w-0 items-center gap-2">
        <StatusIcon
          className={cn(
            "size-4 shrink-0",
            connected ? "text-emerald-400" : connecting ? "text-amber-400 animate-spin" : "text-slate-500"
          )}
        />
        <span className={cn("inline-flex size-2 shrink-0 rounded-full", dot)} />
        <span className="truncate text-xs font-medium text-slate-300">{label}</span>
      </div>

      <div className="flex items-center gap-2">
        <BatteryIndicator battery={racket.battery} />
      </div>
    </header>
  );
}
