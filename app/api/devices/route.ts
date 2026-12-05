import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { deviceSchema } from "@/lib/validation/schemas";
import { createDevice, listDevices, ServiceError } from "@/lib/sessions/service";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const devices = await listDevices(user.id);
  return NextResponse.json({ devices });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = deviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  }

  try {
    const device = await createDevice(user.id, {
      deviceId: parsed.data.deviceId,
      name: parsed.data.name,
      model: parsed.data.model || undefined,
      firmwareVersion: parsed.data.firmwareVersion || undefined,
      hardwareVersion: parsed.data.hardwareVersion || undefined,
      sensorModel: parsed.data.sensorModel || undefined,
      samplingRateHz: parsed.data.samplingRateHz,
    });
    return NextResponse.json({ device }, { status: 201 });
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
