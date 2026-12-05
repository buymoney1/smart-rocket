import { describe, it, expect } from "vitest";
import {
  parseImuDataView,
  toMotionSample,
  PACKET_LENGTH,
  ACCEL_LSB_PER_G,
  GYRO_LSB_PER_DPS,
  RACKET_SERVICE_UUID,
  RACKET_CHARACTERISTIC_UUID,
  RACKET_DEVICE_NAME,
} from "@/lib/racketBle";

/**
 * Build a 16-byte little-endian packet exactly as the ESP32 firmware sends it:
 *   uint32 timestamp_ms, int16 ax, ay, az, gx, gy, gz  (packed, LE).
 */
function buildPacket(fields: {
  timestampMs: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
}): DataView {
  const buf = new ArrayBuffer(PACKET_LENGTH);
  const view = new DataView(buf);
  view.setUint32(0, fields.timestampMs >>> 0, true);
  view.setInt16(4, fields.ax, true);
  view.setInt16(6, fields.ay, true);
  view.setInt16(8, fields.az, true);
  view.setInt16(10, fields.gx, true);
  view.setInt16(12, fields.gy, true);
  view.setInt16(14, fields.gz, true);
  return view;
}

describe("BLE protocol constants match firmware", () => {
  it("exposes the firmware UUIDs and device name", () => {
    expect(RACKET_SERVICE_UUID).toBe("4fafc201-1fb5-459e-8fcc-c5c9c331914b");
    expect(RACKET_CHARACTERISTIC_UUID).toBe("beb5483e-36e1-4688-b7f5-ea07361b26a8");
    expect(RACKET_DEVICE_NAME).toBe("SmartTT_Racket");
    expect(PACKET_LENGTH).toBe(16);
  });

  it("uses the BMI160 ±16g / ±2000dps sensitivities", () => {
    expect(ACCEL_LSB_PER_G).toBe(2048);
    expect(GYRO_LSB_PER_DPS).toBeCloseTo(16.384, 3);
  });
});

describe("parseImuDataView", () => {
  it("decodes all fields with correct offsets, order and little-endianness", () => {
    const p = buildPacket({
      timestampMs: 0x01020304, // 16909060
      ax: 2048, // +1 g
      ay: -2048, // -1 g
      az: 2048, // +1 g
      gx: 16384, // +1000 dps (half scale)
      gy: -8192, // -500 dps
      gz: 0,
    });

    const parsed = parseImuDataView(p);
    expect(parsed).not.toBeNull();
    const s = parsed!;

    // timestamp LE: bytes 04 03 02 01 -> 0x01020304
    expect(s.timestampMs).toBe(0x01020304);

    expect(s.axRaw).toBe(2048);
    expect(s.ayRaw).toBe(-2048);
    expect(s.azRaw).toBe(2048);
    expect(s.gxRaw).toBe(16384);
    expect(s.gyRaw).toBe(-8192);
    expect(s.gzRaw).toBe(0);

    expect(s.axG).toBeCloseTo(1, 5);
    expect(s.ayG).toBeCloseTo(-1, 5);
    expect(s.azG).toBeCloseTo(1, 5);

    expect(s.gxDps).toBeCloseTo(1000, 3);
    expect(s.gyDps).toBeCloseTo(-500, 3);
    expect(s.gzDps).toBeCloseTo(0, 6);
  });

  it("computes correct magnitudes", () => {
    // accel (3,4,0) LSB-scaled: use raw counts for exactly 3g and 4g on X/Y.
    const p = buildPacket({
      timestampMs: 1,
      ax: 3 * ACCEL_LSB_PER_G,
      ay: 4 * ACCEL_LSB_PER_G,
      az: 0,
      gx: 0,
      gy: 0,
      gz: 16384, // +1000 dps on Z (integer raw; half scale)
    });
    const s = parseImuDataView(p)!;
    expect(s.accelMagnitudeG).toBeCloseTo(5, 5);
    expect(s.gyroMagnitudeDps).toBeCloseTo(1000, 3);
  });

  it("handles two's-complement negative extrema (-32768)", () => {
    const p = buildPacket({
      timestampMs: 0xffffffff,
      ax: -32768,
      ay: -32768,
      az: -32768,
      gx: -32768,
      gy: -32768,
      gz: -32768,
    });
    const s = parseImuDataView(p)!;
    expect(s.timestampMs).toBe(0xffffffff);
    expect(s.axRaw).toBe(-32768);
    expect(s.axG).toBeCloseTo(-16, 5); // -32768 / 2048 = -16 g (full range)
    expect(s.gxDps).toBeCloseTo(-2000, 1); // -32768 / 16.384 = -2000 dps
  });

  it("rejects packets shorter than 16 bytes", () => {
    const short = new DataView(new ArrayBuffer(8));
    expect(parseImuDataView(short)).toBeNull();
  });

  it("accepts a packet of exactly 16 bytes and ignores trailing bytes", () => {
    const buf = new ArrayBuffer(20);
    const dv = new DataView(buf);
    dv.setUint32(0, 42, true);
    dv.setInt16(8, 2048, true); // az = 1g
    const s = parseImuDataView(dv);
    expect(s).not.toBeNull();
    expect(s!.timestampMs).toBe(42);
    expect(s!.azG).toBeCloseTo(1, 5);
  });

  it("reads correctly from a DataView with a non-zero byteOffset", () => {
    // Simulate a view into a larger buffer (like a reused characteristic buffer).
    const backing = new ArrayBuffer(32);
    const dv = new DataView(backing, 8, 16);
    dv.setUint32(0, 7, true);
    dv.setInt16(8, 1024, true); // az = 0.5 g
    const s = parseImuDataView(dv);
    expect(s).not.toBeNull();
    expect(s!.timestampMs).toBe(7);
    expect(s!.azG).toBeCloseTo(0.5, 5);
  });
});

describe("toMotionSample", () => {
  it("maps a parsed packet to the canonical g/dps sample", () => {
    const p = buildPacket({
      timestampMs: 500,
      ax: 0,
      ay: 0,
      az: 2048,
      gx: 16384,
      gy: 0,
      gz: 0,
    });
    const motion = toMotionSample(parseImuDataView(p)!);
    expect(motion.t).toBe(500);
    expect(motion.ax).toBeCloseTo(0, 6);
    expect(motion.ay).toBeCloseTo(0, 6);
    expect(motion.az).toBeCloseTo(1, 5);
    expect(motion.gx).toBeCloseTo(1000, 3);
    expect(motion.gy).toBeCloseTo(0, 6);
    expect(motion.gz).toBeCloseTo(0, 6);
  });
});
