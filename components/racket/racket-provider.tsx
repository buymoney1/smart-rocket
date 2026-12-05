"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  RACKET_SERVICE_UUID,
  RACKET_CHARACTERISTIC_UUID,
  RACKET_DEVICE_NAME,
} from "@/lib/racketBle";
import {
  RACKET_BATTERY_CHARACTERISTIC_UUID,
  parseBatteryPacket,
  batteryStateFromPacket,
  INITIAL_BATTERY_STATE,
  type BatteryState,
} from "@/lib/battery";
import type {
  BluetoothDevice,
  BluetoothRemoteGATTServer,
  BluetoothRemoteGATTService,
  BluetoothRemoteGATTCharacteristic,
} from "@/types/web-bluetooth";

/** High-level connection status shared across the whole app. */
export type RacketStatus =
  | "unsupported"
  | "idle"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

/** Result of a successful `connect()` — the caller uses these to stream IMU data. */
export interface RacketConnection {
  device: BluetoothDevice;
  server: BluetoothRemoteGATTServer;
  imuCharacteristic: BluetoothRemoteGATTCharacteristic;
}

export interface RacketContextValue {
  /** Web Bluetooth availability in this browser. */
  supported: boolean;
  status: RacketStatus;
  /** Human-readable (Persian) status message for UI. */
  message: string;
  /** Connected device name (falls back to the firmware default). */
  deviceName: string;
  /** Connected device id (BluetoothDevice.id), if any. */
  deviceId: string | null;
  /** Real battery telemetry state (never fabricated). */
  battery: BatteryState;
  /**
   * Establish (or reuse) the BLE connection. Resolves to the connection or
   * `null` on failure. The caller shows its own toast on success/failure; this
   * method only updates `status`/`message`.
   */
  connect(): Promise<RacketConnection | null>;
  /** Tear down the shared connection. */
  disconnect(): void;
}

const RacketContext = createContext<RacketContextValue | null>(null);

export function useRacket(): RacketContextValue {
  const ctx = useContext(RacketContext);
  if (!ctx) {
    throw new Error("useRacket must be used within <RacketProvider>");
  }
  return ctx;
}

export function RacketProvider({ children }: { children: ReactNode }) {
  const [supported, setSupported] = useState(true);
  const [status, setStatus] = useState<RacketStatus>("idle");
  const [message, setMessage] = useState("قطع (آماده اتصال)");
  const [deviceName, setDeviceName] = useState(RACKET_DEVICE_NAME);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [battery, setBattery] = useState<BatteryState>(INITIAL_BATTERY_STATE);

  const deviceRef = useRef<BluetoothDevice | null>(null);
  const batteryCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const gattDisconnectAttachedRef = useRef(false);
  const connectingRef = useRef(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.bluetooth) {
      setSupported(false);
      setStatus("unsupported");
      setMessage("مرورگر از Web Bluetooth پشتیبانی نمی‌کند");
    }
  }, []);

  const handleBatteryValue = useCallback((view: DataView | undefined) => {
    if (!view) return;
    const packet = parseBatteryPacket(view);
    if (!packet) return;
    setBattery(batteryStateFromPacket(packet, Date.now()));
  }, []);

  const onBatteryEvent = useCallback(
    (event: Event) => {
      const target = event.target as BluetoothRemoteGATTCharacteristic | null;
      handleBatteryValue(target?.value);
    },
    [handleBatteryValue]
  );

  const detachBattery = useCallback(() => {
    const char = batteryCharRef.current;
    if (char) {
      char.removeEventListener("characteristicvaluechanged", onBatteryEvent);
      void char.stopNotifications().catch(() => {});
    }
    batteryCharRef.current = null;
  }, [onBatteryEvent]);

  const onGattDisconnect = useCallback(() => {
    detachBattery();
    setStatus("disconnected");
    setMessage("ارتباط بلوتوث قطع شد");
    // Preserve the last reading but label it stale — never show it as live.
    setBattery((prev) =>
      prev.status === "live" ? { ...prev, status: "stale" } : { status: "disconnected" }
    );
  }, [detachBattery]);

  const subscribeBattery = useCallback(
    async (service: BluetoothRemoteGATTService) => {
      // Ensure a single subscription even if connect() is called again on an
      // already-connected device (e.g. navigating between pages).
      detachBattery();
      try {
        const characteristic = await service.getCharacteristic(
          RACKET_BATTERY_CHARACTERISTIC_UUID
        );
        batteryCharRef.current = characteristic;

        // Read the current value once (if supported) then stream notifications.
        if (characteristic.properties.read) {
          try {
            const value = await characteristic.readValue();
            handleBatteryValue(value);
          } catch {
            /* ignore read failure; notifications may still work */
          }
        } else if (characteristic.value) {
          handleBatteryValue(characteristic.value);
        }

        if (characteristic.properties.notify) {
          await characteristic.startNotifications();
          characteristic.addEventListener("characteristicvaluechanged", onBatteryEvent);
        }
      } catch {
        // Characteristic absent (e.g. older firmware) — report unavailable.
        setBattery({ status: "unavailable", reason: "characteristic-missing" });
      }
    },
    [detachBattery, handleBatteryValue, onBatteryEvent]
  );

  const connect = useCallback(async (): Promise<RacketConnection | null> => {
    if (typeof navigator === "undefined" || !navigator.bluetooth) {
      setSupported(false);
      setStatus("unsupported");
      setMessage("مرورگر از Web Bluetooth پشتیبانی نمی‌کند (Chrome/Edge)");
      return null;
    }
    if (connectingRef.current) return null;
    connectingRef.current = true;
    setStatus("connecting");

    try {
      let device = deviceRef.current;
      let server: BluetoothRemoteGATTServer | null = null;

      // Silent reconnect to the previously authorised device (no chooser prompt).
      if (device && device.gatt) {
        try {
          setMessage("در حال اتصال مجدد به راکت…");
          server = await device.gatt.connect();
        } catch {
          server = null;
        }
      }

      if (!device || !server) {
        setMessage("در حال جستجوی راکت…");
        device = await navigator.bluetooth.requestDevice({
          filters: [{ name: RACKET_DEVICE_NAME }, { services: [RACKET_SERVICE_UUID] }],
          optionalServices: [RACKET_SERVICE_UUID],
        });
        deviceRef.current = device;

        if (!gattDisconnectAttachedRef.current) {
          device.addEventListener("gattserverdisconnected", onGattDisconnect);
          gattDisconnectAttachedRef.current = true;
        }

        setMessage("در حال اتصال به GATT…");
        server = (await device.gatt?.connect()) ?? null;
        if (!server) throw new Error("اتصال به GATT ممکن نشد");
      }

      const service = await server.getPrimaryService(RACKET_SERVICE_UUID);
      const imuCharacteristic = await service.getCharacteristic(RACKET_CHARACTERISTIC_UUID);

      // Battery is a separate characteristic; failure must not break IMU.
      void subscribeBattery(service);

      setDeviceName(device.name || RACKET_DEVICE_NAME);
      setDeviceId(device.id ?? null);
      setStatus("connected");
      setMessage("متصل و در حال دریافت داده زنده");

      return { device, server, imuCharacteristic };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "خطای نامشخص";
      setStatus("error");
      setMessage(`خطا: ${msg}`);
      return null;
    } finally {
      connectingRef.current = false;
    }
  }, [onGattDisconnect, subscribeBattery]);

  const disconnect = useCallback(() => {
    detachBattery();
    try {
      if (deviceRef.current?.gatt?.connected) deviceRef.current.gatt.disconnect();
    } catch {
      /* ignore */
    }
    setStatus("disconnected");
    setMessage("قطع شد");
    setBattery((prev) =>
      prev.status === "live" ? { ...prev, status: "stale" } : { status: "disconnected" }
    );
  }, [detachBattery]);

  useEffect(() => {
    return () => {
      detachBattery();
      if (deviceRef.current && gattDisconnectAttachedRef.current) {
        deviceRef.current.removeEventListener("gattserverdisconnected", onGattDisconnect);
      }
    };
  }, [detachBattery, onGattDisconnect]);

  const value = useMemo<RacketContextValue>(
    () => ({
      supported,
      status,
      message,
      deviceName,
      deviceId,
      battery,
      connect,
      disconnect,
    }),
    [supported, status, message, deviceName, deviceId, battery, connect, disconnect]
  );

  return <RacketContext.Provider value={value}>{children}</RacketContext.Provider>;
}
