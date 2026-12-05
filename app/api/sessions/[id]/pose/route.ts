import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { getSessionPose } from "@/lib/sessions/service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const pose = await getSessionPose(user.id, id);
  if (!pose) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({
    sessionId: pose.sessionId,
    sampleCount: pose.sampleCount,
    poseRateHz: pose.poseRateHz,
    startTimestampMs: pose.startTimestampMs,
    endTimestampMs: pose.endTimestampMs,
    summary: pose.summary,
    frames: pose.framesParsed,
  });
}
