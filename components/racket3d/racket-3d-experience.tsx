"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import {
  Bluetooth,
  BluetoothOff,
  Loader2,
  Activity,
  Gauge,
  Compass,
  Crosshair,
  RotateCcw,
  Play,
  Pause,
  GaugeCircle,
  ShieldAlert,
  Info,
  Film,
  Radio,
} from "lucide-react";
import {
  parseImuDataView,
} from "@/lib/racketBle";
import {
  createFilterState,
  stepFilter,
  summarizeFrames,
  type OrientationFrame,
  type OrientationSummary,
  type OrientationFilterState,
} from "@/lib/sensor/orientation3d";
import { generateOrientationInsights, type OrientationInsight } from "@/lib/coaching/orientation-insights";
import type {
  BluetoothDevice,
  BluetoothRemoteGATTCharacteristic,
} from "@/types/web-bluetooth";
import { useRacket } from "@/components/racket/racket-provider";
import { Card, CardTitle, Stat, Badge, EmptyState } from "@/components/ui/primitives";
import { AngleChart, type AnglePoint } from "./angle-chart";
import type { Quat } from "./racket-scene";

const RacketScene = dynamic(() => import("./racket-scene").then((m) => m.RacketScene), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-xs text-slate-500">
      در حال بارگذاری نمایش سه‌بعدی…
    </div>
  ),
});

const SAMPLING_RATE_HZ = 200;
const BUFFER_MAX = 1200; // rolling live buffer length
const CALIBRATION_MS = 1500;

const QUALITY_FA: Record<OrientationSummary["quality"], { label: string; tone: "emerald" | "amber" | "rose" }> = {
  RELIABLE: { label: "قابل اتکا", tone: "emerald" },
  DEGRADED: { label: "کاهش کیفیت", tone: "amber" },
  UNRELIABLE: { label: "غیرقابل اتکا", tone: "rose" },
};

export interface ReplayRow {
  id: string;
  label: string;
  sampleCount: number;
}

interface LiveReadout {
  roll: number;
  pitch: number;
  yaw: number;
  gyro: number;
  confidence: number;
}

const IDENTITY: Quat = [0, 0, 0, 1];

export function Racket3DExperience({ replaySessions }: { replaySessions: ReplayRow[] }) {
  const [supported, setSupported] = useState(true);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("قطع (آماده اتصال)");
  const [mode, setMode] = useState<"live" | "replay">("live");
  const racket = useRacket();

  const [readout, setReadout] = useState<LiveReadout | null>(null);
  const [chart, setChart] = useState<AnglePoint[]>([]);
  const [summary, setSummary] = useState<OrientationSummary | null>(null);
  const [insights, setInsights] = useState<OrientationInsight[]>([]);

  // Calibration
  const [calibrating, setCalibrating] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const gyroBiasRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const calibAccumRef = useRef<{ x: number; y: number; z: number; n: number }>({ x: 0, y: 0, z: 0, n: 0 });
  const calibStartRef = useRef(0);

  // Orientation pipeline refs
  const filterRef = useRef<OrientationFilterState>(createFilterState());
  const bufferRef = useRef<OrientationFrame[]>([]);
  const quatRef = useRef<Quat>(IDENTITY);

  const calibratingRef = useRef(false);

  const finishCalibration = useCallback(() => {
    const acc = calibAccumRef.current;
    if (acc.n > 0) {
      gyroBiasRef.current = { x: acc.x / acc.n, y: acc.y / acc.n, z: acc.z / acc.n };
      setCalibrated(true);
      toast.success("کالیبراسیون ژیروسکوپ انجام شد");
    }
    calibratingRef.current = false;
    calibAccumRef.current = { x: 0, y: 0, z: 0, n: 0 };
    setCalibrating(false);
    filterRef.current = createFilterState();
    bufferRef.current = [];
  }, []);

  // BLE refs
  const deviceRef = useRef<BluetoothDevice | null>(null);
  const charRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const deviceListenerRef = useRef(false);

  // Replay state
  const [replayId, setReplayId] = useState<string>("");
  const [replayFrames, setReplayFrames] = useState<OrientationFrame[]>([]);
  const [replayLoading, setReplayLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [cursor, setCursor] = useState(0);
  const playTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.bluetooth) setSupported(false);
  }, []);

  // --- Live packet handler -------------------------------------------------
  const handlePacket = useCallback((event: Event) => {
    const target = event.target as BluetoothRemoteGATTCharacteristic | null;
    if (!target?.value) return;
    const parsed = parseImuDataView(target.value);
    if (!parsed) return;

    // Calibration accumulation (device should be still).
    if (calibratingRef.current) {
      const acc = calibAccumRef.current;
      acc.x += parsed.gxDps;
      acc.y += parsed.gyDps;
      acc.z += parsed.gzDps;
      acc.n += 1;
      if (performance.now() - calibStartRef.current > CALIBRATION_MS) {
        finishCalibration();
      }
      return; // don't feed orientation while calibrating
    }

    const bias = gyroBiasRef.current;
    const sample = {
      t: parsed.timestampMs,
      ax: parsed.axG,
      ay: parsed.ayG,
      az: parsed.azG,
      gx: parsed.gxDps - bias.x,
      gy: parsed.gyDps - bias.y,
      gz: parsed.gzDps - bias.z,
    };

    const frame = stepFilter(filterRef.current, sample);
    bufferRef.current.push(frame);
    if (bufferRef.current.length > BUFFER_MAX) bufferRef.current.shift();
    quatRef.current = [frame.qx, frame.qy, frame.qz, frame.qw];
  }, []);

  const startCalibration = useCallback(() => {
    if (!connected) {
      toast.error("ابتدا راکت را متصل کنید");
      return;
    }
    calibAccumRef.current = { x: 0, y: 0, z: 0, n: 0 };
    calibStartRef.current = performance.now();
    calibratingRef.current = true;
    setCalibrating(true);
    toast.info("راکت را بی‌حرکت نگه دارید؛ در حال کالیبراسیون…");
  }, [connected]);

  // --- Live display loop ---------------------------------------------------
  useEffect(() => {
    if (mode !== "live") return;
    const id = setInterval(() => {
      const buf = bufferRef.current;
      if (buf.length === 0) return;
      const last = buf[buf.length - 1];
      setReadout({
        roll: last.rollDeg,
        pitch: last.pitchDeg,
        yaw: last.yawDeg,
        gyro: 0,
        confidence: last.confidence,
      });
      // Chart: downsample buffer to <= 140 points.
      const step = Math.max(1, Math.ceil(buf.length / 140));
      const pts: AnglePoint[] = [];
      for (let i = 0; i < buf.length; i += step) {
        pts.push({ t: Math.round((buf[i].tMs - buf[0].tMs) / 10) / 100, roll: buf[i].rollDeg, pitch: buf[i].pitchDeg });
      }
      setChart(pts);
      const fs = filterRef.current;
      const sum = summarizeFrames(buf, fs.peakGyro, fs.saturated);
      setSummary(sum);
      setInsights(generateOrientationInsights(buf, sum));
    }, 140);
    return () => clearInterval(id);
  }, [mode]);

  // --- BLE connect/disconnect ---------------------------------------------
  const handleDisconnect = useCallback(() => {
    setConnected(false);
    setStatus("ارتباط بلوتوث قطع شد");
    toast.warning("ارتباط راکت قطع شد");
  }, []);

  const connect = async () => {
    if (!racket.supported) {
      toast.error("مرورگر از Web Bluetooth پشتیبانی نمی‌کند (Chrome/Edge)");
      return;
    }
    setBusy(true);
    try {
      const conn = await racket.connect();
      if (!conn) {
        setConnected(false);
        setStatus("اتصال به راکت ناموفق بود");
        toast.error("اتصال به راکت ناموفق بود");
        return;
      }

      deviceRef.current = conn.device;

      const characteristic = conn.imuCharacteristic;
      if (charRef.current && charRef.current !== characteristic) {
        charRef.current.removeEventListener("characteristicvaluechanged", handlePacket);
      }
      charRef.current = characteristic;
      await characteristic.startNotifications();
      characteristic.addEventListener("characteristicvaluechanged", handlePacket);

      if (!deviceListenerRef.current) {
        conn.device.addEventListener("gattserverdisconnected", handleDisconnect);
        deviceListenerRef.current = true;
      }

      filterRef.current = createFilterState();
      bufferRef.current = [];
      setConnected(true);
      setStatus("متصل و در حال دریافت داده زنده");
      toast.success("راکت متصل شد");
    } catch (err) {
      setConnected(false);
      const msg = err instanceof Error ? err.message : "خطای نامشخص";
      setStatus(`خطا: ${msg}`);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    try {
      if (charRef.current) {
        charRef.current.removeEventListener("characteristicvaluechanged", handlePacket);
        await charRef.current.stopNotifications().catch(() => {});
      }
    } finally {
      racket.disconnect();
      setConnected(false);
      setStatus("قطع شد");
    }
  };

  useEffect(() => {
    return () => {
      if (charRef.current) charRef.current.removeEventListener("characteristicvaluechanged", handlePacket);
      if (deviceRef.current) deviceRef.current.removeEventListener("gattserverdisconnected", handleDisconnect);
      if (playTimerRef.current) window.clearInterval(playTimerRef.current);
    };
  }, [handlePacket, handleDisconnect]);

  // --- Replay --------------------------------------------------------------
  const loadReplay = async (id: string) => {
    setReplayId(id);
    if (!id) {
      setReplayFrames([]);
      return;
    }
    setReplayLoading(true);
    try {
      const res = await fetch(`/api/sessions/${id}/pose`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "بارگذاری بازپخش ناموفق بود");
      const frames = (data.frames ?? []) as OrientationFrame[];
      setReplayFrames(frames);
      setCursor(0);
      if (frames.length > 0) {
        quatRef.current = [frames[0].qx, frames[0].qy, frames[0].qz, frames[0].qw];
        const sum: OrientationSummary =
          data.summary && typeof data.summary === "object"
            ? (data.summary as OrientationSummary)
            : summarizeFrames(frames, 0, 0);
        setSummary(sum);
        setInsights(generateOrientationInsights(frames, sum));
      }
      // build chart
      const step = Math.max(1, Math.ceil(frames.length / 140));
      const pts: AnglePoint[] = [];
      for (let i = 0; i < frames.length; i += step) {
        pts.push({
          t: Math.round((frames[i].tMs - (frames[0]?.tMs ?? 0)) / 10) / 100,
          roll: frames[i].rollDeg,
          pitch: frames[i].pitchDeg,
        });
      }
      setChart(pts);
      if (frames.length > 0) {
        setReadout({ roll: frames[0].rollDeg, pitch: frames[0].pitchDeg, yaw: frames[0].yawDeg, gyro: 0, confidence: frames[0].confidence });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در بازپخش");
    } finally {
      setReplayLoading(false);
    }
  };

  const applyCursor = useCallback(
    (idx: number) => {
      setReplayFrames((frames) => {
        if (frames.length === 0) return frames;
        const i = Math.max(0, Math.min(frames.length - 1, idx));
        const f = frames[i];
        quatRef.current = [f.qx, f.qy, f.qz, f.qw];
        setReadout({ roll: f.rollDeg, pitch: f.pitchDeg, yaw: f.yawDeg, gyro: 0, confidence: f.confidence });
        setCursor(i);
        return frames;
      });
    },
    []
  );

  useEffect(() => {
    if (!playing || replayFrames.length === 0) return;
    const rate = 20; // poseRateHz
    const intervalMs = 1000 / rate / speed;
    playTimerRef.current = window.setInterval(() => {
      setCursor((c) => {
        const next = c + 1;
        if (next >= replayFrames.length) {
          setPlaying(false);
          return replayFrames.length - 1;
        }
        const f = replayFrames[next];
        quatRef.current = [f.qx, f.qy, f.qz, f.qw];
        setReadout({ roll: f.rollDeg, pitch: f.pitchDeg, yaw: f.yawDeg, gyro: 0, confidence: f.confidence });
        return next;
      });
    }, intervalMs);
    return () => {
      if (playTimerRef.current) window.clearInterval(playTimerRef.current);
    };
  }, [playing, speed, replayFrames]);

  const modeSwitch = (m: "live" | "replay") => {
    setPlaying(false);
    setMode(m);
    if (m === "live") {
      quatRef.current = IDENTITY;
    }
  };

  const showReference = false; // no valid reference orientation dataset exists yet

  const quality = summary ? QUALITY_FA[summary.quality] : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-100">
            <Compass className="size-6 text-emerald-400" />
            تحلیل سه‌بعدی راکت
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            نمایش زندهٔ وضعیت فضایی راکت و تحلیل زاویه بر پایه داده واقعی IMU
          </p>
        </div>
        <div className="flex rounded-xl border border-white/10 p-1 text-sm">
          <button
            onClick={() => modeSwitch("live")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${mode === "live" ? "bg-emerald-500/15 text-emerald-300" : "text-slate-400"}`}
          >
            <Radio className="size-4" /> زنده
          </button>
          <button
            onClick={() => modeSwitch("replay")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${mode === "replay" ? "bg-emerald-500/15 text-emerald-300" : "text-slate-400"}`}
          >
            <Film className="size-4" /> بازپخش
          </button>
        </div>
      </div>

      {mode === "live" && !supported && (
        <Card className="flex items-center gap-3 border-amber-500/30 bg-amber-500/10">
          <ShieldAlert className="size-5 text-amber-400" />
          <p className="text-sm text-amber-200">این مرورگر از Web Bluetooth پشتیبانی نمی‌کند. از Chrome/Edge استفاده کنید.</p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        {/* 3D viewport */}
        <Card className="p-0 lg:col-span-3">
          <div className="relative h-[420px] w-full overflow-hidden rounded-2xl">
            <RacketScene quatRef={quatRef} showReference={showReference} />
            <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300">
              جهت صفحه: بردار سبز (+Z)
            </div>
          </div>
        </Card>

        {/* Controls + panels */}
        <div className="space-y-4 lg:col-span-2">
          {mode === "live" ? (
            <Card>
              <CardTitle icon={Bluetooth} action={<Badge tone={connected ? "emerald" : "slate"}>{connected ? "متصل" : "قطع"}</Badge>}>
                اتصال راکت
              </CardTitle>
              <p className="mb-3 text-xs text-slate-500">{status}</p>
              <div className="flex flex-wrap gap-2">
                {!connected ? (
                  <button
                    onClick={connect}
                    disabled={busy || !supported}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <Bluetooth className="size-4" />}
                    اتصال
                  </button>
                ) : (
                  <button
                    onClick={disconnect}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-500/90 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-rose-400"
                  >
                    <BluetoothOff className="size-4" /> قطع
                  </button>
                )}
                <button
                  onClick={startCalibration}
                  disabled={!connected || calibrating}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50"
                >
                  {calibrating ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
                  کالیبراسیون
                </button>
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span className="text-slate-500">وضعیت کالیبراسیون:</span>
                <Badge tone={calibrated ? "emerald" : "amber"}>{calibrated ? "انجام‌شده" : "انجام نشده"}</Badge>
              </div>
            </Card>
          ) : (
            <Card>
              <CardTitle icon={Film}>بازپخش جلسه</CardTitle>
              {replaySessions.length === 0 ? (
                <EmptyState icon={Film} title="جلسه قابل بازپخشی نیست" description="پس از ثبت یک جلسه کامل، بازپخش سه‌بعدی آن اینجا نمایش داده می‌شود." />
              ) : (
                <div className="space-y-3">
                  <select
                    value={replayId}
                    onChange={(e) => loadReplay(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">— انتخاب جلسه —</option>
                    {replaySessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({s.sampleCount} فریم)
                      </option>
                    ))}
                  </select>

                  {replayLoading && <p className="text-xs text-slate-500">در حال بارگذاری…</p>}

                  {replayFrames.length > 0 && (
                    <>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setPlaying((p) => !p)}
                          className="flex size-9 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                        >
                          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                        </button>
                        <button
                          onClick={() => applyCursor(0)}
                          className="flex size-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/5"
                          title="ابتدا"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                        <select
                          value={speed}
                          onChange={(e) => setSpeed(Number(e.target.value))}
                          className="rounded-lg border border-white/10 bg-slate-950/60 px-2 py-1.5 text-xs text-slate-200"
                        >
                          <option value={0.25}>۰٫۲۵×</option>
                          <option value={0.5}>۰٫۵×</option>
                          <option value={1}>۱×</option>
                          <option value={2}>۲×</option>
                        </select>
                        <span className="ml-auto text-[11px] text-slate-500" dir="ltr">
                          {cursor + 1} / {replayFrames.length}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={replayFrames.length - 1}
                        value={cursor}
                        onChange={(e) => applyCursor(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </>
                  )}
                </div>
              )}
            </Card>
          )}

          {/* Angle values panel */}
          <Card>
            <CardTitle icon={Gauge} action={quality ? <Badge tone={quality.tone}>{quality.label}</Badge> : null}>
              مقادیر زاویه
            </CardTitle>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { k: "Roll", v: readout?.roll },
                { k: "Pitch", v: readout?.pitch },
                { k: "Yaw تخمینی", v: readout?.yaw },
              ].map((item) => (
                <div key={item.k} className="rounded-xl border border-white/5 bg-slate-800/30 p-2">
                  <div className="text-[10px] text-slate-500">{item.k}</div>
                  <div className="numeric font-mono text-sm text-slate-100" dir="ltr">
                    {item.v === undefined || item.v === null ? "—" : `${item.v.toFixed(1)}°`}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">اطمینان تخمین</span>
                <span className="numeric text-slate-200">
                  {readout ? `${Math.round(readout.confidence * 100)}٪` : "—"}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${Math.round((readout?.confidence ?? 0) * 100)}%` }}
                />
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Angle chart */}
      <Card>
        <CardTitle icon={Activity}>نمودار تغییر زاویه</CardTitle>
        <AngleChart data={chart} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Reference comparison */}
        <Card>
          <CardTitle icon={Crosshair} action={<Badge tone="rose">Reference Unavailable</Badge>}>
            مقایسه با الگوی مرجع
          </CardTitle>
          <div className="flex items-start gap-2 rounded-xl border border-white/5 bg-slate-800/30 p-3 text-[11px] leading-5 text-slate-400">
            <Info className="mt-0.5 size-4 shrink-0 text-slate-500" />
            <span>
              مجموعه داده مرجع فعلی (TTSWING-main) فقط ویژگی‌های تجمعی هر ضربه را دارد و هیچ
              داده Orientation یا زاویه سه‌بعدی راکت (Ground Truth) در آن منتشر نشده است. بنابراین
              مقایسه زاویه با حالت «در دسترس نبودن مرجع» نمایش داده می‌شود و هیچ زاویه مرجعی
              جعل نمی‌شود. با افزودن مجموعه داده دارای زاویه و تکنیک، این بخش فعال خواهد شد.
            </span>
          </div>
          {summary && (
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-slate-800/30 p-2">
                <div className="text-[10px] text-slate-500">میانگین Roll (مرحله فعلی)</div>
                <div className="numeric text-slate-200" dir="ltr">{summary.meanRollDeg}°</div>
              </div>
              <div className="rounded-lg bg-slate-800/30 p-2">
                <div className="text-[10px] text-slate-500">میانگین Pitch</div>
                <div className="numeric text-slate-200" dir="ltr">{summary.meanPitchDeg}°</div>
              </div>
            </div>
          )}
        </Card>

        {/* Insights */}
        <Card>
          <CardTitle icon={GaugeCircle}>تحلیل و پیشنهاد اصلاح زاویه</CardTitle>
          {insights.length === 0 ? (
            <p className="text-sm text-slate-500">برای تحلیل زاویه، داده کافی موجود نیست.</p>
          ) : (
            <ul className="space-y-2">
              {insights.map((ins, i) => (
                <li key={i} className="rounded-xl border border-white/5 bg-slate-800/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={ins.kind === "CORRECTION" ? "emerald" : ins.kind === "WARNING" ? "amber" : "sky"}>
                      {ins.kind === "CORRECTION" ? "اصلاح" : ins.kind === "WARNING" ? "هشدار" : "اطلاع"}
                    </Badge>
                    <span className="text-xs font-medium text-slate-200">{ins.title}</span>
                    <span className="text-[10px] text-slate-500">اطمینان {Math.round(ins.confidence * 100)}٪</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-slate-400">{ins.body}</p>
                  <p className="mt-1 text-[10px] text-slate-500">دلیل: {ins.reason}</p>
                  {ins.fix && <p className="mt-1 text-[11px] text-emerald-300">اصلاح: {ins.fix}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Data quality / limitations */}
      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="فریم‌های تحلیل" value={summary.frameCount} icon={Activity} />
          <Stat label="اوج سرعت زاویه‌ای" value={`${summary.peakGyroDps} dps`} icon={Gauge} />
          <Stat label="میانگین اطمینان" value={`${Math.round(summary.meanConfidence * 100)}٪`} icon={Compass} />
          <Stat
            label="اشباع ژیروسکوپ"
            value={`${Math.round(summary.saturationFraction * 100)}٪`}
            icon={ShieldAlert}
            tone={summary.saturationFraction > 0 ? "rose" : "emerald"}
          />
        </div>
      )}

      <Card className="border-white/5 bg-slate-900/30">
        <CardTitle icon={Info}>محدودیت‌های علمی تخمین زاویه</CardTitle>
        <ul className="space-y-1 text-[11px] leading-6 text-slate-500">
          <li>• ژیروسکوپ و شتاب‌سنج بدون مغناطیس‌سنج نمی‌توانند جهت مطلق (Yaw) را تعیین کنند؛ Yaw نسبی است و Drift دارد.</li>
          <li>• در حرکت‌های سریع، شتاب خطی، تخمین زاویه نسبت به زمین را تحت تأثیر قرار می‌دهد.</li>
          <li>• زاویه نسبت به زمین با زاویه نسبت به بدن بازیکن یکسان نیست؛ IMU وضعیت دست و بدن را مشخص نمی‌کند.</li>
          <li>• برای دقت بیشتر، پیش از هر جلسه دستگاه را بی‌حرکت کالیبره کنید.</li>
        </ul>
      </Card>
    </div>
  );
}
