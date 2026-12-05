"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import {
  Bluetooth,
  BluetoothOff,
  Play,
  Save,
  Activity,
  Gauge,
  RadioTower,
  AlertTriangle,
  Loader2,
  Compass,
  RotateCcw,
  Info,
  Crosshair,
  Waves,
} from "lucide-react";
import {
  RACKET_DEVICE_NAME,
  parseImuDataView,
  type ParsedImuSample,
} from "@/lib/racketBle";
import type {
  BluetoothDevice,
  BluetoothRemoteGATTCharacteristic,
} from "@/types/web-bluetooth";
import { useRacket } from "@/components/racket/racket-provider";
import type { MotionSample } from "@/lib/sensor/types";
import {
  createFilterState,
  stepFilter,
  type OrientationFrame,
  type OrientationFilterState,
  type OrientationQuality,
} from "@/lib/sensor/orientation3d";
import { LiveStrokeDetector } from "@/lib/motion/live-detection";
import { analyzeLiveStroke } from "@/lib/motion/stroke-analysis";
import type { Handedness, LiveStrokeAnalysis } from "@/lib/motion/types";
import { Card, CardTitle, Badge, Stat } from "@/components/ui/primitives";
import { AngleChart, type AnglePoint } from "@/components/racket3d/angle-chart";
import { LiveImuChart, type ImuChartPoint } from "./live-imu-chart";
import { LiveStrokePanel } from "./live-stroke-panel";
import { LiveStrokeHistory } from "./live-stroke-history";
import { ReferenceComparisonPanel } from "./reference-comparison";
import { getTechniqueReference, referenceQuaternion } from "@/lib/motion/technique-reference";
import { cn } from "@/lib/utils";
import type { Quat } from "@/components/racket3d/racket-scene";

const RacketScene = dynamic(
  () => import("@/components/racket3d/racket-scene").then((m) => m.RacketScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-xs text-slate-500">
        در حال بارگذاری نمایش سه‌بعدی…
      </div>
    ),
  }
);

const SAMPLING_RATE_HZ = 200;
const FLUSH_EVERY_SAMPLES = 400;
const CHART_POINTS = 200;
const FRAME_BUFFER_MAX = 1200;
const CALIBRATION_MS = 1500;
const MAX_STROKES = 40;
const IDENTITY: Quat = [0, 0, 0, 1];

const QUALITY_FA: Record<OrientationQuality, { label: string; tone: "emerald" | "amber" | "rose" }> = {
  RELIABLE: { label: "قابل اتکا", tone: "emerald" },
  DEGRADED: { label: "کاهش کیفیت", tone: "amber" },
  UNRELIABLE: { label: "غیرقابل اتکا", tone: "rose" },
};

interface OrientationReadout {
  roll: number;
  pitch: number;
  yaw: number;
  confidence: number;
  quality: OrientationQuality;
}

function qualityFromConfidence(mean: number): OrientationQuality {
  return mean >= 0.7 ? "RELIABLE" : mean >= 0.45 ? "DEGRADED" : "UNRELIABLE";
}

function downsample<T>(arr: T[], max: number): T[] {
  if (arr.length <= max) return arr.slice();
  const step = Math.ceil(arr.length / max);
  const out: T[] = [];
  for (let i = 0; i < arr.length; i += step) out.push(arr[i]);
  if (out[out.length - 1] !== arr[arr.length - 1]) out.push(arr[arr.length - 1]);
  return out;
}

export function LiveMonitor({ handedness: handednessProp }: { handedness?: Handedness }) {
  const router = useRouter();
  const racket = useRacket();

  const [supported, setSupported] = useState(true);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("قطع (آماده اتصال)");
  const [deviceName, setDeviceName] = useState("SmartTT_Racket");

  const [latest, setLatest] = useState<ParsedImuSample | null>(null);
  const [packetCount, setPacketCount] = useState(0);
  const [rateHz, setRateHz] = useState(0);
  const [chartData, setChartData] = useState<ImuChartPoint[]>([]);
  const [angleChart, setAngleChart] = useState<AnglePoint[]>([]);
  const [orientation, setOrientation] = useState<OrientationReadout | null>(null);
  const [strokes, setStrokes] = useState<LiveStrokeAnalysis[]>([]);

  const [calibrating, setCalibrating] = useState(false);
  const [calibrated, setCalibrated] = useState(false);

  const [recording, setRecording] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [recordedSamples, setRecordedSamples] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  // BLE refs
  const deviceRef = useRef<BluetoothDevice | null>(null);
  const charRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const deviceListenerRef = useRef(false);
  const deviceRecordIdRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const recordingRef = useRef(false);

  // Recording refs
  const recBufferRef = useRef<MotionSample[]>([]);
  const packetTimesRef = useRef<number[]>([]);
  const packetCountRef = useRef(0);
  const startedAtRef = useRef<number>(0);
  const flushingRef = useRef(false);

  // Live sensor / orientation refs
  const latestRef = useRef<ParsedImuSample | null>(null);
  const imuChartRef = useRef<ImuChartPoint[]>([]);
  const angleChartRef = useRef<AnglePoint[]>([]);
  const bufFramesRef = useRef<OrientationFrame[]>([]);
  const filterRef = useRef<OrientationFilterState>(createFilterState());
  const quatRef = useRef<Quat>(IDENTITY);
  const referenceQuatRef = useRef<Quat>(IDENTITY);

  // Motion intelligence refs
  const detectorRef = useRef<LiveStrokeDetector>(new LiveStrokeDetector());
  const strokesRef = useRef<LiveStrokeAnalysis[]>([]);
  const strokeSeqRef = useRef(0);
  const handednessRef = useRef<Handedness>(handednessProp ?? "UNKNOWN");

  // Calibration refs
  const calibratingRef = useRef(false);
  const gyroBiasRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const calibAccumRef = useRef<{ x: number; y: number; z: number; n: number }>({ x: 0, y: 0, z: 0, n: 0 });
  const calibStartRef = useRef(0);

  useEffect(() => {
    handednessRef.current = handednessProp ?? "UNKNOWN";
  }, [handednessProp]);

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.bluetooth) {
      setSupported(false);
    }
  }, []);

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
    bufFramesRef.current = [];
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

  const handlePacket = useCallback((event: Event) => {
    const target = event.target as BluetoothRemoteGATTCharacteristic | null;
    if (!target?.value) return;
    const parsed = parseImuDataView(target.value);
    if (!parsed) return;

    latestRef.current = parsed;
    packetCountRef.current += 1;

    // Rate estimate over ~1s window.
    const now = performance.now();
    packetTimesRef.current.push(now);
    while (packetTimesRef.current.length > 0 && now - packetTimesRef.current[0] > 1000) {
      packetTimesRef.current.shift();
    }

    // Live IMU chart ring buffer (real magnitudes).
    imuChartRef.current.push({
      t: parsed.timestampMs,
      a: parsed.accelMagnitudeG,
      g: parsed.gyroMagnitudeDps,
    });
    if (imuChartRef.current.length > CHART_POINTS) imuChartRef.current.shift();

    // Recording buffer (raw physical units; server applies its own calibration).
    if (recordingRef.current) {
      recBufferRef.current.push({
        t: parsed.timestampMs,
        ax: parsed.axG,
        ay: parsed.ayG,
        az: parsed.azG,
        gx: parsed.gxDps,
        gy: parsed.gyDps,
        gz: parsed.gzDps,
      });
    }

    // Calibration accumulation (device should be still); skip orientation while active.
    if (calibratingRef.current) {
      const acc = calibAccumRef.current;
      acc.x += parsed.gxDps;
      acc.y += parsed.gyDps;
      acc.z += parsed.gzDps;
      acc.n += 1;
      if (now - calibStartRef.current > CALIBRATION_MS) finishCalibration();
      return;
    }

    const bias = gyroBiasRef.current;
    const sample: MotionSample = {
      t: parsed.timestampMs,
      ax: parsed.axG,
      ay: parsed.ayG,
      az: parsed.azG,
      gx: parsed.gxDps - bias.x,
      gy: parsed.gyDps - bias.y,
      gz: parsed.gzDps - bias.z,
    };

    // Orientation (complementary filter) -> 3D quaternion.
    const frame = stepFilter(filterRef.current, sample);
    bufFramesRef.current.push(frame);
    if (bufFramesRef.current.length > FRAME_BUFFER_MAX) bufFramesRef.current.shift();
    quatRef.current = [frame.qx, frame.qy, frame.qz, frame.qw];

    angleChartRef.current.push({ t: frame.tMs, roll: frame.rollDeg, pitch: frame.pitchDeg });
    if (angleChartRef.current.length > CHART_POINTS) angleChartRef.current.shift();

    // Incremental stroke detection -> per-stroke analysis.
    const detected = detectorRef.current.push(sample);
    if (detected) {
      const n = detected.samples.length;
      const analysis = analyzeLiveStroke({
        id: strokeSeqRef.current + 1,
        samples: detected.samples,
        segment: {
          startIndex: 0,
          endIndex: Math.max(0, n - 1),
          peakIndex: Math.max(0, Math.min(n - 1, detected.peakIndex)),
          startTimeMs: detected.startTimeMs,
          endTimeMs: detected.endTimeMs,
          peakTimeMs: detected.peakTimeMs,
        },
        handedness: handednessRef.current,
      });
      strokeSeqRef.current += 1;
      strokesRef.current.push(analysis);
      if (strokesRef.current.length > MAX_STROKES) strokesRef.current.shift();
    }
  }, [finishCalibration]);

  // UI refresh loop (decoupled from the 200 Hz packet rate).
  useEffect(() => {
    const id = setInterval(() => {
      setLatest(latestRef.current);
      setPacketCount(packetCountRef.current);
      setRateHz(packetTimesRef.current.length);
      setChartData(downsample(imuChartRef.current, CHART_POINTS));
      setAngleChart(downsample(angleChartRef.current, CHART_POINTS));

      const buf = bufFramesRef.current;
      if (buf.length > 0) {
        const last = buf[buf.length - 1];
        setOrientation({
          roll: last.rollDeg,
          pitch: last.pitchDeg,
          yaw: last.yawDeg,
          confidence: last.confidence,
          quality: qualityFromConfidence(last.confidence),
        });
      }

      setStrokes(strokesRef.current.slice());

      if (recordingRef.current) {
        setRecordedSamples(recBufferRef.current.length);
        setElapsedSec((Date.now() - startedAtRef.current) / 1000);
      }
    }, 120);
    return () => clearInterval(id);
  }, []);

  const flushBatch = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid || flushingRef.current) return;
    if (recBufferRef.current.length === 0) return;

    flushingRef.current = true;
    const batch = recBufferRef.current.splice(0, recBufferRef.current.length);
    try {
      const res = await fetch(`/api/sessions/${sid}/batches`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          samples: batch,
          startTimestampMs: batch[0].t,
          endTimestampMs: batch[batch.length - 1].t,
          samplingRateHz: SAMPLING_RATE_HZ,
        }),
      });
      if (!res.ok) {
        recBufferRef.current.unshift(...batch);
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "خطا در ارسال داده");
      }
    } catch {
      recBufferRef.current.unshift(...batch);
      toast.error("خطا در ارسال داده به سرور");
    } finally {
      flushingRef.current = false;
    }
  }, []);

  // Periodic flush while recording.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      if (recBufferRef.current.length >= FLUSH_EVERY_SAMPLES) void flushBatch();
    }, 3000);
    return () => clearInterval(id);
  }, [recording, flushBatch]);

  const handleDisconnect = useCallback(() => {
    setConnected(false);
    setStatus("ارتباط بلوتوث قطع شد");
    detectorRef.current.reset();
    if (recordingRef.current) {
      recordingRef.current = false;
      setRecording(false);
      void flushBatch();
      toast.warning("ارتباط قطع شد. داده‌های تا این لحظه حفظ شد؛ می‌توانید جلسه را نهایی کنید.");
    }
  }, [flushBatch]);

  const connect = async () => {
    if (!racket.supported) {
      toast.error("مرورگر شما از Web Bluetooth پشتیبانی نمی‌کند (Chrome/Edge)");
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
      setDeviceName(conn.device.name || RACKET_DEVICE_NAME);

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

      // Fresh orientation / detection state on (re)connect.
      filterRef.current = createFilterState();
      bufFramesRef.current = [];
      detectorRef.current.reset();

      setConnected(true);
      setStatus("متصل و در حال دریافت داده زنده");
      toast.success("راکت متصل شد");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "خطای نامشخص";
      setConnected(false);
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
      detectorRef.current.reset();
      setConnected(false);
      setStatus("قطع شد");
    }
  };

  const startRecording = async () => {
    if (!connected) {
      toast.error("ابتدا راکت را متصل کنید");
      return;
    }
    setBusy(true);
    try {
      const devRes = await fetch("/api/devices", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          deviceId: deviceRef.current?.id || deviceName,
          name: deviceName,
          samplingRateHz: SAMPLING_RATE_HZ,
        }),
      });
      const devData = await devRes.json();
      if (!devRes.ok) throw new Error(devData.error || "ثبت دستگاه ناموفق بود");
      deviceRecordIdRef.current = devData.device.id;

      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          deviceRecordId: deviceRecordIdRef.current,
          samplingRateHz: SAMPLING_RATE_HZ,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "شروع جلسه ناموفق بود");

      sessionIdRef.current = data.session.id;
      setSessionId(data.session.id);
      recBufferRef.current = [];
      startedAtRef.current = Date.now();
      recordingRef.current = true;
      setRecording(true);
      setRecordedSamples(0);
      setElapsedSec(0);

      // Reset per-session stroke intelligence.
      detectorRef.current.reset();
      strokesRef.current = [];
      strokeSeqRef.current = 0;
      setStrokes([]);

      toast.success("ثبت شروع شد");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در شروع ثبت");
    } finally {
      setBusy(false);
    }
  };

  const finishRecording = async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    setBusy(true);
    try {
      recordingRef.current = false;
      setRecording(false);
      await flushBatch();
      if (recBufferRef.current.length > 0) {
        const batch = recBufferRef.current.splice(0, recBufferRef.current.length);
        await fetch(`/api/sessions/${sid}/batches`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            samples: batch,
            startTimestampMs: batch[0].t,
            endTimestampMs: batch[batch.length - 1].t,
            samplingRateHz: SAMPLING_RATE_HZ,
          }),
        }).catch(() => {});
      }
      const res = await fetch(`/api/sessions/${sid}/finish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ durationSec: (Date.now() - startedAtRef.current) / 1000 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "نهایی‌سازی جلسه ناموفق بود");
      toast.success("جلسه ذخیره و تحلیل شد");
      router.push(`/sessions/${sid}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در نهایی‌سازی");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    return () => {
      if (charRef.current) {
        charRef.current.removeEventListener("characteristicvaluechanged", handlePacket);
      }
      if (deviceRef.current) {
        deviceRef.current.removeEventListener("gattserverdisconnected", handleDisconnect);
      }
    };
  }, [handlePacket, handleDisconnect]);

  const accelMag = latest?.accelMagnitudeG ?? 0;
  const gyroMag = latest?.gyroMagnitudeDps ?? 0;
  const latestStroke = strokes.length > 0 ? strokes[strokes.length - 1] : null;
  const latestStrokeType = latestStroke?.classification.type ?? null;
  const latestStrokeId = latestStroke?.id ?? 0;
  const referenceAvailable = latestStrokeType
    ? getTechniqueReference(latestStrokeType).available
    : false;
  const quality = orientation ? QUALITY_FA[orientation.quality] : null;

  // Update the reference (ideal) racket orientation whenever a new stroke type is
  // detected. The reference quaternion comes from the coaching-standard target for
  // that stroke type (never a random/fixed number).
  useEffect(() => {
    if (!latestStrokeType) return;
    const q = referenceQuaternion(getTechniqueReference(latestStrokeType));
    if (q) referenceQuatRef.current = q as Quat;
  }, [latestStrokeType, latestStrokeId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-100">
            <Compass className="size-6 text-emerald-400" />
            مانیتور زنده و تحلیل هوشمند حرکت
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            دستگاه: {deviceName} •{" "}
            <span className={connected ? "text-emerald-400" : "text-slate-500"}>{status}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
              <BluetoothOff className="size-4" />
              قطع اتصال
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

          {!recording && !sessionId && (
            <button
              onClick={startRecording}
              disabled={busy || !connected}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
            >
              <Play className="size-4" />
              شروع ثبت
            </button>
          )}
          {sessionId && (
            <button
              onClick={finishRecording}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              پایان و ذخیره
            </button>
          )}
          {recording && (
            <Badge tone="rose">
              <span className="size-2 rounded-full bg-rose-400" /> در حال ثبت
            </Badge>
          )}
        </div>
      </div>

      {!supported && (
        <Card className="flex items-center gap-3 border-amber-500/30 bg-amber-500/10">
          <AlertTriangle className="size-5 text-amber-400" />
          <p className="text-sm text-amber-200">
            این مرورگر از Web Bluetooth پشتیبانی نمی‌کند. برای اتصال راکت از Chrome یا Edge استفاده کنید.
          </p>
        </Card>
      )}

      {/* 3D viewport + orientation/sensor readouts */}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="p-0 lg:col-span-3">
          <div className="relative h-[420px] w-full overflow-hidden rounded-2xl">
            <RacketScene
              quatRef={quatRef}
              referenceQuatRef={referenceQuatRef}
              showReference={referenceAvailable}
              smoothing={0.4}
            />
            <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300">
              جهت صفحه: بردار سبز (+Z)
            </div>
            {referenceAvailable && (
              <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1 rounded-lg bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-emerald-400" /> راکت شما
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-sky-400" /> راکت مرجع
                </span>
              </div>
            )}
            {!connected && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/40">
                <span className="rounded-lg bg-slate-950/80 px-3 py-1.5 text-xs text-slate-300">
                  برای نمایش زنده، راکت را متصل کنید
                </span>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardTitle
              icon={Compass}
              action={quality ? <Badge tone={quality.tone}>{quality.label}</Badge> : null}
            >
              وضعیت راکت
            </CardTitle>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { k: "Roll", v: orientation?.roll },
                { k: "Pitch", v: orientation?.pitch },
                { k: "Yaw تخمینی", v: orientation?.yaw },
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
                <span className="text-slate-500">اطمینان تخمین زاویه</span>
                <span className="numeric text-slate-200">
                  {orientation ? `${Math.round(orientation.confidence * 100)}٪` : "—"}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={cn(
                    "h-full rounded-full",
                    (orientation?.confidence ?? 0) >= 0.7
                      ? "bg-emerald-500"
                      : (orientation?.confidence ?? 0) >= 0.45
                        ? "bg-amber-500"
                        : "bg-rose-500"
                  )}
                  style={{ width: `${Math.round((orientation?.confidence ?? 0) * 100)}%` }}
                />
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 text-xs">
              <span className="text-slate-500">کالیبراسیون:</span>
              <Badge tone={calibrated ? "emerald" : "amber"}>{calibrated ? "انجام‌شده" : "انجام نشده"}</Badge>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="شتاب کل" value={`${accelMag.toFixed(2)} g`} icon={Activity} tone="emerald" />
            <Stat label="سرعت زاویه‌ای" value={`${gyroMag.toFixed(0)} dps`} icon={Gauge} tone="amber" />
            <Stat label="نرخ بسته" value={`${rateHz}/s`} icon={RadioTower} />
            <Stat label="ضربات شناسایی‌شده" value={strokes.length} icon={Activity} tone="emerald" />
          </div>
        </div>
      </div>

      {/* Reference racket comparison */}
      <ReferenceComparisonPanel analysis={latestStroke} />

      {/* Live IMU chart + angle chart */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={Activity}>نمودار زنده سنسور</CardTitle>
          <LiveImuChart data={chartData} />
        </Card>
        <Card>
          <CardTitle icon={Compass}>نمودار تغییر زاویه راکت</CardTitle>
          <AngleChart data={angleChart} />
        </Card>
      </div>

      {/* Latest stroke analysis + history */}
      <div className="grid gap-4 lg:grid-cols-2">
        <LiveStrokePanel analysis={latestStroke} />
        <LiveStrokeHistory strokes={strokes} />
      </div>

      {/* Session recording status */}
      <Card>
        <CardTitle icon={RadioTower}>وضعیت ثبت جلسه</CardTitle>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <InfoCell label="بسته‌های دریافتی" value={packetCount.toString()} />
          <InfoCell label="نمونه‌های ثبت‌شده" value={recordedSamples.toString()} />
          <InfoCell label="مدت جلسه" value={`${elapsedSec.toFixed(1)}s`} />
          <InfoCell
            label="وضعیت"
            value={recording ? "در حال ثبت" : sessionId ? "آماده نهایی‌سازی" : "غیرفعال"}
          />
        </div>
        {sessionId && !recording && (
          <p className="mt-3 text-xs text-amber-300">
            این جلسه هنوز نهایی نشده است. برای پردازش و مشاهده تحلیل، روی «پایان و ذخیره» بزنید.
          </p>
        )}
      </Card>

      {/* Limits / honesty */}
      <Card className="border-white/5 bg-slate-900/30">
        <CardTitle icon={Info}>محدودیت‌های علمی تحلیل زنده</CardTitle>
        <ul className="space-y-1 text-[11px] leading-6 text-slate-500">
          <li>• ژیروسکوپ و شتاب‌سنج بدون مغناطیس‌سنج جهت مطلق (Yaw) را نمی‌سنجند؛ Yaw نسبی است و Drift دارد.</li>
          <li>• در حرکت‌های سریع، شتاب خطی تخمین زاویه نسبت به زمین را تحت تأثیر قرار می‌دهد.</li>
          <li>• زاویه نسبت به زمین با زاویه نسبت به بدن بازیکن یکسان نیست؛ IMU وضعیت دست و بدن را مشخص نمی‌کند.</li>
          <li>• نوع ضربه با قواعد قابل‌تست از داده واقعی تخمین زده می‌شود؛ برخورد توپ، محل تماس و نوع چرخش توپ با یک سنسور شش‌محوره قابل تشخیص قطعی نیست.</li>
          <li>• تشخیص فورهند/بک‌هند بر پایهٔ علامت چرخش نسبی و دست غالب است و نیازمند اعتبارسنجی با راکت فیزیکی است.</li>
          <li>• برای دقت بیشتر، پیش از هر جلسه دستگاه را بی‌حرکت کالیبره کنید.</li>
        </ul>
        <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
          <Crosshair className="size-3 text-sky-400" />
          مرجع مقایسه فقط توزیع کلی TTSWING-main است؛ مرجع اختصاصی نوع ضربه در دسترس نیست.
          <Waves className="ml-2 size-3 text-emerald-400" />
          معماری طبقه‌بندی برای افزودن مدل ML آماده است.
        </div>
      </Card>
    </div>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-slate-800/30 p-3">
      <div className="text-[10px] text-slate-500">{label}</div>
      <div className={cn("numeric mt-1 font-mono text-slate-100")}>{value}</div>
    </div>
  );
}
