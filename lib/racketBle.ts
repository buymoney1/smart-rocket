/**
 * Smart racket BLE protocol — parsed from the ESP32-C3 firmware
 * (`smartracket.ino`). DO NOT change these values without changing the firmware.
 *
 * Firmware ground truth (`smartracket.ino`):
 *  - Device name:          "SmartTT_Racket"
 *  - Service UUID:         "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
 *  - Characteristic UUID:  "beb5483e-36e1-4688-b7f5-ea07361b26a8" (NOTIFY only)
 *  - Sensor:               BMI160, accelerometer ±16 g, gyroscope ±2000 dps
 *  - ODR / sampling:       200 Hz
 *  - Packet: packed 16-byte little-endian struct, sent verbatim via
 *    `imuCharacteristic->setValue(reinterpret_cast<uint8_t*>(&packet), 16)`:
 *
 *      offset  field            type
 *      0..3    timestamp_ms     uint32  (firmware `millis()`; device-boot ms)
 *      4..5    ax               int16   (raw LSB)
 *      6..7    ay               int16
 *      8..9    az               int16
 *     10..11   gx               int16
 *     12..13   gy               int16
 *     14..15   gz               int16
 *
 * IMPORTANT — units on the wire:
 *  The firmware transmits the **raw BMI160 16-bit counts** (it only optionally
 *  removes a gyro bias when `gyroCalibrated`; it does NOT convert to g / dps).
 *  The firmware declares `ACC_LSB_PER_G = 2048` and `GYR_LSB_PER_DPS = 16.4`, but
 *  those constants are never applied to the payload. The client therefore performs
 *  the conversion using the BMI160 datasheet sensitivities for the configured
 *  ranges: 2048 LSB/g (±16 g) and 16.384 LSB/(°/s) (±2000 dps, = 32768/2000). The
 *  firmware's rounded 16.4 is a 0.1 % display-only convenience and is intentionally
 *  not used here, because the true half-scale integer 16384 must map to exactly
 *  1000 dps.
 */

export const RACKET_SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
export const RACKET_CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
export const RACKET_DEVICE_NAME = "SmartTT_Racket";

/** Packet length in bytes (packed C struct on the ESP32). */
export const PACKET_LENGTH = 16;

/** Byte offsets within the 16-byte notification payload. */
export const PACKET_OFFSETS = {
  timestampMs: 0,
  ax: 4,
  ay: 6,
  az: 8,
  gx: 10,
  gy: 12,
  gz: 14,
} as const;

/** BMI160 sensitivity at ±16 g. */
export const ACCEL_LSB_PER_G = 2048.0;
/** BMI160 sensitivity at ±2000 dps (datasheet: 16.384 LSB/°/s). */
export const GYRO_LSB_PER_DPS = 16.384;

export interface RawImuPacket {
  timestampMs: number;
  axRaw: number;
  ayRaw: number;
  azRaw: number;
  gxRaw: number;
  gyRaw: number;
  gzRaw: number;
}

export interface ParsedImuSample extends RawImuPacket {
  axG: number;
  ayG: number;
  azG: number;
  accelMagnitudeG: number;
  gxDps: number;
  gyDps: number;
  gzDps: number;
  gyroMagnitudeDps: number;
}

export interface HitEvent {
  id: number;
  timestampMs: number;
  peakAccelG: number;
  peakGyroDps: number;
}

/**
 * Parse one 16-byte BLE notification into physical units.
 *
 * Returns `null` for packets shorter than 16 bytes (e.g. truncated / control
 * packets) so the caller can safely ignore them.
 */
export function parseImuDataView(view: DataView): ParsedImuSample | null {
  if (view.byteLength < PACKET_LENGTH) {
    return null;
  }

  // All fields are little-endian, matching the packed struct on the ESP32.
  // DataView offsets are relative to this view's own byteOffset, so this is safe
  // even when the characteristic value is a view into a larger buffer.
  const timestampMs = view.getUint32(PACKET_OFFSETS.timestampMs, true);
  const axRaw = view.getInt16(PACKET_OFFSETS.ax, true);
  const ayRaw = view.getInt16(PACKET_OFFSETS.ay, true);
  const azRaw = view.getInt16(PACKET_OFFSETS.az, true);
  const gxRaw = view.getInt16(PACKET_OFFSETS.gx, true);
  const gyRaw = view.getInt16(PACKET_OFFSETS.gy, true);
  const gzRaw = view.getInt16(PACKET_OFFSETS.gz, true);

  const axG = axRaw / ACCEL_LSB_PER_G;
  const ayG = ayRaw / ACCEL_LSB_PER_G;
  const azG = azRaw / ACCEL_LSB_PER_G;
  const accelMagnitudeG = Math.hypot(axG, ayG, azG);

  const gxDps = gxRaw / GYRO_LSB_PER_DPS;
  const gyDps = gyRaw / GYRO_LSB_PER_DPS;
  const gzDps = gzRaw / GYRO_LSB_PER_DPS;
  const gyroMagnitudeDps = Math.hypot(gxDps, gyDps, gzDps);

  return {
    timestampMs,
    axRaw,
    ayRaw,
    azRaw,
    gxRaw,
    gyRaw,
    gzRaw,
    axG,
    ayG,
    azG,
    accelMagnitudeG,
    gxDps,
    gyDps,
    gzDps,
    gyroMagnitudeDps,
  };
}

/**
 * Convert a parsed sample into the canonical pipeline `MotionSample`
 * (g + dps). Convenience wrapper so live and 3D paths share one mapping.
 */
export function toMotionSample(parsed: ParsedImuSample): {
  t: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
} {
  return {
    t: parsed.timestampMs,
    ax: parsed.axG,
    ay: parsed.ayG,
    az: parsed.azG,
    gx: parsed.gxDps,
    gy: parsed.gyDps,
    gz: parsed.gzDps,
  };
}
