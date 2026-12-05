import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { finishSessionSchema } from "@/lib/validation/schemas";
import { finishSession, ServiceError } from "@/lib/sessions/service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const parsed = finishSessionSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  }

  try {
    const session = await finishSession(user.id, id, parsed.data);
    return NextResponse.json({ session }, { status: 200 });
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
