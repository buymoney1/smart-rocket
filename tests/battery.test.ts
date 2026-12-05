import { describe, it, expect } from "vitest";
import {
  parseBatteryPacket,
  voltageToPercent,
  batteryLevel,
  batteryStateFromPacket,
  BATTERY_PACKET_LENGTH,
  BATTERY_FLAG_VALID,
  BATTERY_FLAG_CHARGING,
  RACKET_BATTERY_CHARACTERISTIC_UUID,
} from "@/lib/battery";

/** Build an 8-byte little-endian battery packet as the firmware emits it. */
function buildBatteryPacket(fields: {
  timestampMs: number;
  batteryMv: number;
  percent: number;
  flags: number;
}): DataView {
  const buf = new ArrayBuffer(BATTERY_PACKET_LENGTH);
  const view = new DataView(buf);
  view.setUint32(0, fields.timestampMs >>> 0, true);
  view.setUint16(4, fields.batteryMv, true);
  view.setUint8(6, fields.percent);
  view.setUint8(7, fields.flags);
  return view;
}

describe("battery protocol constants", () => {
  it("exposes the battery characteristic UUID and packet length", () => {
    expect(RACKET_BATTERY_CHARACTERISTIC_UUID).toBe("beb5483f-36e1-4688-b7f5-ea07361b26a8");
    expect(BATTERY_PACKET_LENGTH).toBe(8);
    expect(BATTERY_FLAG_VALID).toBe(0x01);
    expect(BATTERY_FLAG_CHARGING).toBe(0x02);
  });
});

describe("parseBatteryPacket", () => {
  it("decodes all fields with correct offsets/endianness", () => {
    const p = buildBatteryPacket({
      timestampMs: 0x01020304,
      batteryMv: 3950,
      percent: 80,
      flags: BATTERY_FLAG_VALID | BATTERY_FLAG_CHARGING,
    });
    const parsed = parseBatteryPacket(p);
    expect(parsed).not.toBeNull();
    expect(parsed!.timestampMs).toBe(0x01020304);
    expect(parsed!.batteryMv).toBe(3950);
    expect(parsed!.percentByte).toBe(80);
    expect(parsed!.valid).toBe(true);
    expect(parsed!.charging).toBe(true);
    expect(parsed!.firmwarePercentKnown).toBe(true);
  });

  it("reports invalid when the valid flag is clear", () => {
    const p = buildBatteryPacket({ timestampMs: 1, batteryMv: 4000, percent: 0xff, flags: 0 });
    const parsed = parseBatteryPacket(p)!;
    expect(parsed.valid).toBe(false);
    expect(parsed.charging).toBe(false);
    expect(parsed.firmwarePercentKnown).toBe(false);
  });

  it("rejects packets shorter than 8 bytes", () => {
    expect(parseBatteryPacket(new DataView(new ArrayBuffer(4)))).toBeNull();
  });
});

describe("voltageToPercent (1S Li-ion curve)", () => {
  it("maps anchor points", () => {
    expect(voltageToPercent(4200)).toBeCloseTo(100, 5);
    expect(voltageToPercent(3700)).toBeCloseTo(50, 5);
    expect(voltageToPercent(3000)).toBeCloseTo(0, 5);
  });

  it("clamps out-of-range voltages", () => {
    expect(voltageToPercent(5000)).toBe(100);
    expect(voltageToPercent(2500)).toBe(0);
  });

  it("interpolates between anchors", () => {
    // 3950 sits between 4000 (80%) and 3900 (70%) -> 75%.
    expect(voltageToPercent(3950)).toBeCloseTo(75, 5);
  });
});

describe("batteryLevel", () => {
  it("classifies charge bands", () => {
    expect(batteryLevel(80)).toBe("ok");
    expect(batteryLevel(20)).toBe("low");
    expect(batteryLevel(10)).toBe("critical");
    expect(batteryLevel(5)).toBe("critical");
    expect(batteryLevel(null)).toBe("unknown");
  });
});

describe("batteryStateFromPacket", () => {
  it("produces a live state from a valid packet using the voltage curve", () => {
    const parsed = parseBatteryPacket(
      buildBatteryPacket({ timestampMs: 10, batteryMv: 4000, percent: 0xff, flags: BATTERY_FLAG_VALID })
    )!;
    const state = batteryStateFromPacket(parsed, 123);
    expect(state.status).toBe("live");
    if (state.status === "live") {
      expect(state.percent).toBe(80);
      expect(state.millivolts).toBe(4000);
      expect(state.receivedAt).toBe(123);
    }
  });

  it("produces a stale state when requested", () => {
    const parsed = parseBatteryPacket(
      buildBatteryPacket({ timestampMs: 10, batteryMv: 3700, percent: 0xff, flags: BATTERY_FLAG_VALID })
    )!;
    const state = batteryStateFromPacket(parsed, 1, true);
    expect(state.status).toBe("stale");
  });

  it("returns unavailable for an invalid packet (no fabricated value)", () => {
    const parsed = parseBatteryPacket(
      buildBatteryPacket({ timestampMs: 10, batteryMv: 0, percent: 0xff, flags: 0 })
    )!;
    const state = batteryStateFromPacket(parsed, 1);
    expect(state.status).toBe("unavailable");
  });
});
