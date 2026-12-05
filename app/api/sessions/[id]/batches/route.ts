import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { batchSchema } from "@/lib/validation/schemas";
import { addBatch, ServiceError } from "@/lib/sessions/service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = batchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  }

  try {
    const batch = await addBatch(user.id, id, parsed.data);
    return NextResponse.json({ ok: true, batchId: batch.id, sampleCount: batch.sampleCount }, { status: 201 });
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
