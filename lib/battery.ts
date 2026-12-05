/**
 * Smart racket battery protocol — client side.
 *
 * IMPORTANT — hardware honesty:
 *  The shipped ESP32-C3 firmware (`smartracket.ino`) does **not** currently
 *  measure battery voltage. There is no documented voltage divider, no chosen
 *  ADC GPIO, and no confirmed battery chemistry in the repository. This module
 *  therefore defines the *plumbing* only:
 *
 *   - A separate BLE characteristic UUID for battery telemetry (so the 16-byte
 *     IMU protocol is never touched).
 *   - A defensive parser for a small 8-byte battery packet.
 *   - A real single-cell Li-ion discharge curve to convert millivolts → percent.
 *
 *  The firmware exposes the characteristic and reports an *invalid* packet
 *  (flags bit0 = 0) until a developer confirms the schematic and enables battery
 *  measurement. The UI must show "Unavailable" in that case and must NEVER
 *  fabricate a voltage or percentage.
 */

/** Battery telemetry characteristic (NOTIFY + READ), under the IMU service. */
export const RACKET_BATTERY_CHARACTERISTIC_UUID = "beb5483f-36e1-4688-b7f5-ea07361b26a8";

/** Battery packet length in bytes (packed C struct on the ESP32). */
export const BATTERY_PACKET_LENGTH = 8;

/** Byte offsets within the 8-byte battery notification payload. */
export const BATTERY_PACKET_OFFSETS = {
  timestampMs: 0,
  batteryMv: 4,
  percent: 6,
  flags: 7,
} as const;

/** Status flag bits carried in the battery packet `flags` byte. */
export const BATTERY_FLAG_VALID = 0x01;
export const BATTERY_FLAG_CHARGING = 0x02;

export interface RawBatteryPacket {
  timestampMs: number;
  batteryMv: number;
  /** Firmware-reported percent (0..100) or 0xff when unknown. */
  percentByte: number;
  flags: number;
}

export interface ParsedBattery extends RawBatteryPacket {
  /** True only when the firmware marks the measurement valid (flags bit0). */
  valid: boolean;
  charging: boolean;
  /** True when the firmware itself supplied a plausible percent value. */
  firmwarePercentKnown: boolean;
}

/**
 * Parse one 8-byte battery notification.
 *
 * Returns `null` for packets shorter than 8 bytes. A parsed packet with
 * `valid === false` must be treated as "unavailable" — do not show a number.
 */
export function parseBatteryPacket(view: DataView): ParsedBattery | null {
  if (view.byteLength < BATTERY_PACKET_LENGTH) {
    return null;
  }

  const timestampMs = view.getUint32(BATTERY_PACKET_OFFSETS.timestampMs, true);
  const batteryMv = view.getUint16(BATTERY_PACKET_OFFSETS.batteryMv, true);
  const percentByte = view.getUint8(BATTERY_PACKET_OFFSETS.percent);
  const flags = view.getUint8(BATTERY_PACKET_OFFSETS.flags);

  return {
    timestampMs,
    batteryMv,
    percentByte,
    flags,
    valid: (flags & BATTERY_FLAG_VALID) !== 0,
    charging: (flags & BATTERY_FLAG_CHARGING) !== 0,
    firmwarePercentKnown: percentByte <= 100,
  };
}

/**
 * Single-cell Li-ion (1S) discharge curve used to convert open-circuit voltage
 * to state-of-charge. Values are a commonly published "resting" Li-ion curve
 * (3.00 V empty → 4.20 V full), given as (millivolts, percent) anchor points.
 *
 * NOTE: this assumes a nominal 3.7 V / 4.2 V single-cell Li-ion (or LiPo)
 * chemistry. If the racket uses a different chemistry (e.g. LiFePO4 or a
 * multi-cell pack) this table must be replaced with the OEM's real discharge
 * curve. The measurement is only meaningful once the firmware reports a valid
 * (loaded/resting) voltage.
 */
export const LI_ION_1S_DISCHARGE_CURVE: ReadonlyArray<readonly [number, number]> = [
  [4200, 100],
  [4150, 95],
  [4100, 90],
  [4000, 80],
  [3900, 70],
  [3800, 60],
  [3750, 55],
  [3700, 50],
  [3650, 45],
  [3600, 40],
  [3550, 35],
  [3500, 30],
  [3450, 25],
  [3400, 20],
  [3350, 15],
  [3300, 10],
  [3250, 7],
  [3200, 5],
  [3100, 3],
  [3000, 0],
];

/**
 * Convert a battery voltage (millivolts) to an estimated percent (0..100) using
 * the Li-ion discharge curve, linearly interpolated between anchor points.
 *
 * Values outside the curve are clamped. This is an estimate, not a coulomb
 * count; it is only as accurate as the assumptions documented above.
 */
export function voltageToPercent(millivolts: number): number {
  if (!Number.isFinite(millivolts)) return 0;

  const curve = LI_ION_1S_DISCHARGE_CURVE;
  const hiMv = curve[0][0];
  const loMv = curve[curve.length - 1][0];

  if (millivolts >= hiMv) return curve[0][1];
  if (millivolts <= loMv) return curve[curve.length - 1][1];

  for (let i = 0; i < curve.length - 1; i++) {
    const [mvHigh, pctHigh] = curve[i];
    const [mvLow, pctLow] = curve[i + 1];
    if (millivolts <= mvHigh && millivolts >= mvLow) {
      const span = mvHigh - mvLow;
      if (span === 0) return pctHigh;
      const ratio = (millivolts - mvLow) / span;
      return pctLow + ratio * (pctHigh - pctLow);
    }
  }

  return 0;
}

/** Battery charge band used to colour the header indicator. */
export type BatteryLevel = "ok" | "low" | "critical" | "unknown";

export const BATTERY_LOW_THRESHOLD = 20;
export const BATTERY_CRITICAL_THRESHOLD = 10;

export function batteryLevel(percent: number | null): BatteryLevel {
  if (percent === null || !Number.isFinite(percent)) return "unknown";
  if (percent <= BATTERY_CRITICAL_THRESHOLD) return "critical";
  if (percent <= BATTERY_LOW_THRESHOLD) return "low";
  return "ok";
}

/**
 * High-level battery state consumed by the UI / provider.
 *
 *  - `live`         — currently receiving valid telemetry from a connected racket.
 *  - `stale`        — last valid value, but the racket is now disconnected;
 *                     MUST be rendered with a "Stale" marker, never as live.
 *  - `disconnected` — racket not connected and no prior reading exists.
 *  - `unavailable`  — connected (or firmware reachable) but the firmware does not
 *                     report a valid battery measurement (no hardware/disabled).
 */
export type BatteryState =
  | { status: "live"; percent: number; millivolts: number; charging: boolean; receivedAt: number }
  | { status: "stale"; percent: number; millivolts: number; charging: boolean; receivedAt: number }
  | { status: "disconnected" }
  | { status: "unavailable"; reason: string };

/** Initial battery state before any connection attempt. */
export const INITIAL_BATTERY_STATE: BatteryState = { status: "disconnected" };

/**
 * Build a live/stale battery state from a parsed packet, or `unavailable` when
 * the packet is not a valid measurement. Percent prefers the real discharge
 * curve; the firmware percent is only used when the curve cannot be applied.
 */
export function batteryStateFromPacket(
  packet: ParsedBattery,
  now: number,
  stale = false
): BatteryState {
  if (!packet.valid) {
    return { status: "unavailable", reason: "firmware-not-configured" };
  }

  const percent =
    packet.batteryMv > 0 ? voltageToPercent(packet.batteryMv) : packet.percentByte;

  return {
    status: stale ? "stale" : "live",
    percent: Math.round(Math.max(0, Math.min(100, percent))),
    millivolts: packet.batteryMv,
    charging: packet.charging,
    receivedAt: now,
  };
}
