import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import type { Handedness } from "@/lib/motion/types";
import { LiveMonitor } from "@/components/monitor/live-monitor";

export default async function MonitorPage() {
  const user = await requireUser();

  // Handedness is used only to label forehand/backhand; it is read server-side
  // from the authenticated user's profile (never trusted from the client).
  const profile = await prisma.playerProfile.findUnique({
    where: { userId: user.id },
    select: { playingHand: true },
  });

  const handedness: Handedness =
    profile?.playingHand === "LEFT" ? "LEFT" : profile?.playingHand === "RIGHT" ? "RIGHT" : "UNKNOWN";

  return <LiveMonitor handedness={handedness} />;
}
