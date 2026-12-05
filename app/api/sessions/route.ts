import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { startSessionSchema } from "@/lib/validation/schemas";
import { listSessions, startSession, ServiceError } from "@/lib/sessions/service";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sessions = await listSessions(user.id);
  return NextResponse.json({ sessions });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const parsed = startSessionSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  }

  try {
    const session = await startSession(user.id, {
      deviceRecordId: parsed.data.deviceRecordId || undefined,
      samplingRateHz: parsed.data.samplingRateHz,
      notes: parsed.data.notes || undefined,
    });
    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
