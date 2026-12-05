import { requireUser } from "@/lib/auth/dal";
import { listReplayableSessions } from "@/lib/sessions/service";
import {
  Racket3DExperience,
  type ReplayRow,
} from "@/components/racket3d/racket-3d-experience";

function formatSessionLabel(date: Date, strokeCount: number | null | undefined): string {
  const d = new Date(date).toLocaleDateString("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const time = new Date(date).toLocaleTimeString("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const strokes = typeof strokeCount === "number" ? ` • ${strokeCount} ضربه` : "";
  return `${d} — ${time}${strokes}`;
}

export default async function Racket3DPage() {
  const user = await requireUser();
  const poses = await listReplayableSessions(user.id);

  const replaySessions: ReplayRow[] = poses.map((p) => ({
    id: p.sessionId,
    label: formatSessionLabel(p.session?.createdAt ?? p.createdAt, p.session?.strokeCount),
    sampleCount: p.sampleCount,
  }));

  return <Racket3DExperience replaySessions={replaySessions} />;
}
