import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { processSession, ALGORITHM_VERSION } from "@/lib/analytics/pipeline";
import { analyzeHealth } from "@/lib/sensor/health";
import { computeOrientation, downsampleFrames } from "@/lib/sensor/orientation3d";
import type { MotionSample } from "@/lib/sensor/types";

export class ServiceError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

function djb2(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export async function listDevices(userId: string) {
  return prisma.racketDevice.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createDevice(
  userId: string,
  input: {
    deviceId: string;
    name: string;
    model?: string;
    firmwareVersion?: string;
    hardwareVersion?: string;
    sensorModel?: string;
    samplingRateHz?: number;
  }
) {
  const existing = await prisma.racketDevice.findUnique({ where: { deviceId: input.deviceId } });
  if (existing) {
    if (existing.userId !== userId) {
      throw new ServiceError("این دستگاه قبلاً به حساب کاربری دیگری متصل شده است", 409);
    }
    return prisma.racketDevice.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        model: input.model || existing.model,
        firmwareVersion: input.firmwareVersion || existing.firmwareVersion,
        hardwareVersion: input.hardwareVersion || existing.hardwareVersion,
        sensorModel: input.sensorModel || existing.sensorModel,
        samplingRateHz: input.samplingRateHz ?? existing.samplingRateHz,
        status: "CONNECTED",
        lastConnectedAt: new Date(),
        lastActiveAt: new Date(),
      },
    });
  }

  return prisma.racketDevice.create({
    data: {
      userId,
      deviceId: input.deviceId,
      name: input.name,
      model: input.model,
      firmwareVersion: input.firmwareVersion,
      hardwareVersion: input.hardwareVersion,
      sensorModel: input.sensorModel,
      samplingRateHz: input.samplingRateHz,
      status: "CONNECTED",
      lastConnectedAt: new Date(),
      lastActiveAt: new Date(),
    },
  });
}

export async function deleteDevice(userId: string, deviceRecordId: string) {
  const device = await prisma.racketDevice.findUnique({ where: { id: deviceRecordId } });
  if (!device || device.userId !== userId) {
    throw new ServiceError("دستگاه یافت نشد", 404);
  }
  await prisma.racketDevice.delete({ where: { id: deviceRecordId } });
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function startSession(
  userId: string,
  input: { deviceRecordId?: string; samplingRateHz: number; notes?: string }
) {
  if (input.deviceRecordId) {
    const device = await prisma.racketDevice.findUnique({ where: { id: input.deviceRecordId } });
    if (!device || device.userId !== userId) {
      throw new ServiceError("دستگاه انتخاب‌شده معتبر نیست", 404);
    }
  }

  return prisma.trainingSession.create({
    data: {
      userId,
      deviceRecordId: input.deviceRecordId,
      status: "RECORDING",
      startedAt: new Date(),
      notes: input.notes,
      algorithmVersion: ALGORITHM_VERSION,
    },
  });
}

export async function addBatch(
  userId: string,
  sessionId: string,
  input: {
    samples: MotionSample[];
    startTimestampMs: number;
    endTimestampMs: number;
    samplingRateHz: number;
  }
) {
  const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } });
  if (!session || session.userId !== userId) {
    throw new ServiceError("جلسه تمرین یافت نشد", 404);
  }
  if (session.status !== "RECORDING" && session.status !== "PAUSED") {
    throw new ServiceError("این جلسه در حال ثبت نیست", 409);
  }

  const payload = JSON.stringify(input.samples);
  const batch = await prisma.sensorBatch.create({
    data: {
      sessionId,
      userId,
      startTimestampMs: input.startTimestampMs,
      endTimestampMs: input.endTimestampMs,
      sampleCount: input.samples.length,
      samplingRateHz: input.samplingRateHz,
      payload,
      integrityHash: djb2(payload),
      dataVersion: "v1",
    },
  });

  await prisma.trainingSession.update({
    where: { id: sessionId },
    data: { sampleCount: { increment: input.samples.length } },
  });

  return batch;
}

export async function finishSession(
  userId: string,
  sessionId: string,
  input: { durationSec?: number; sampleCount?: number }
) {
  const session = await prisma.trainingSession.findUnique({
    where: { id: sessionId },
    include: { batches: { orderBy: { startTimestampMs: "asc" } } },
  });
  if (!session || session.userId !== userId) {
    throw new ServiceError("جلسه تمرین یافت نشد", 404);
  }
  if (session.status === "COMPLETED") {
    throw new ServiceError("این جلسه قبلاً نهایی شده است", 409);
  }

  const samples: MotionSample[] = [];
  let rate = 200;
  for (const b of session.batches) {
    try {
      const parsed = JSON.parse(b.payload) as MotionSample[];
      if (Array.isArray(parsed)) samples.push(...parsed);
      rate = b.samplingRateHz || rate;
    } catch {
      // Skip a corrupted batch but keep the rest.
    }
  }
  samples.sort((a, b) => a.t - b.t);

  const result = processSession(samples, rate);
  const health = analyzeHealth(samples, rate);

  const durationSec =
    input.durationSec ??
    (samples.length > 1 ? (samples[samples.length - 1].t - samples[0].t) / 1000 : 0);

  // Persist strokes (authoritative server-side processing).
  await prisma.detectedStroke.deleteMany({ where: { sessionId } });
  await Promise.all(
    result.strokes.map((s) =>
      prisma.detectedStroke.create({
        data: {
          sessionId,
          userId,
          strokeIndex: s.strokeIndex,
          timestampMs: s.timestampMs,
          durationMs: s.durationMs,
          strokeType: s.strokeType,
          confidence: s.confidence,
          peakAccelG: s.peakAccelG,
          meanAccelG: s.meanAccelG,
          peakGyroDps: s.peakGyroDps,
          meanGyroDps: s.meanGyroDps,
          jerk: s.jerk,
          qualityFlags: s.qualityFlags,
          features: {
            rmsAccelG: s.rmsAccelG,
            rmsGyroDps: s.rmsGyroDps,
            smoothness: s.smoothness,
            peakAccelTimeMs: s.peakAccelTimeMs,
          },
        },
      })
    )
  );

  // Persist score.
  await prisma.performanceScore.deleteMany({ where: { sessionId } });
  await prisma.performanceScore.create({
    data: {
      sessionId,
      userId,
      algorithmVersion: ALGORITHM_VERSION,
      overall: result.scores.overall,
      forehand: result.scores.forehand,
      backhand: result.scores.backhand,
      serve: result.scores.serve,
      swingControl: result.scores.swingControl,
      movementConsistency: result.scores.movementConsistency,
      accelerationControl: result.scores.accelerationControl,
      motionStability: result.scores.motionStability,
      repeatability: result.scores.repeatability,
      details: {
        ...result.scores.details,
        aggregate: result.aggregate,
        modeDistribution: result.modeDistribution,
        comparisons: result.comparisons,
        health,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  // Persist insights.
  await prisma.coachingInsight.deleteMany({ where: { sessionId } });
  await Promise.all(
    result.insights.map((i) =>
      prisma.coachingInsight.create({
        data: {
          userId,
          sessionId,
          kind: i.kind,
          title: i.title,
          body: i.body,
          metric: i.metric,
          playerValue: i.playerValue,
          referenceValue: i.referenceValue,
          difference: i.difference,
          confidence: i.confidence,
          exercise: (i.exercise ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
        },
      })
    )
  );

  // Persist 3D racket pose (downsampled orientation series) for replay.
  await prisma.racketPose.deleteMany({ where: { sessionId } });
  if (samples.length > 0) {
    const orientation = computeOrientation(samples, rate);
    const frames = downsampleFrames(orientation.frames, rate, 20);
    await prisma.racketPose.create({
      data: {
        sessionId,
        userId,
        startTimestampMs: frames.length > 0 ? frames[0].tMs : 0,
        endTimestampMs: frames.length > 0 ? frames[frames.length - 1].tMs : 0,
        sampleCount: frames.length,
        sourceSampleRate: rate,
        poseRateHz: 20,
        algorithmVersion: ALGORITHM_VERSION,
        summary: orientation.summary as unknown as Prisma.InputJsonValue,
        frames: JSON.stringify(frames),
      },
    });
  }

  return prisma.trainingSession.update({
    where: { id: sessionId },
    data: {
      status: "COMPLETED",
      endedAt: new Date(),
      durationSec,
      strokeCount: result.strokeCount,
      sampleCount: samples.length,
      algorithmVersion: ALGORITHM_VERSION,
    },
  });
}

export async function listSessions(userId: string) {
  return prisma.trainingSession.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      scores: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
}

export async function getSessionDetail(userId: string, sessionId: string) {
  const session = await prisma.trainingSession.findUnique({
    where: { id: sessionId },
    include: {
      strokes: { orderBy: { strokeIndex: "asc" } },
      scores: { orderBy: { createdAt: "desc" }, take: 1 },
      insights: true,
      device: true,
    },
  });
  if (!session || session.userId !== userId) {
    throw new ServiceError("جلسه تمرین یافت نشد", 404);
  }
  return session;
}

export async function getSessionPose(userId: string, sessionId: string) {
  const pose = await prisma.racketPose.findFirst({
    where: { sessionId, userId },
    orderBy: { createdAt: "desc" },
  });
  if (!pose) return null;
  // Ownership is enforced by the userId filter above.
  let frames: unknown[] = [];
  try {
    const parsed = JSON.parse(pose.frames);
    if (Array.isArray(parsed)) frames = parsed;
  } catch {
    frames = [];
  }
  return { ...pose, framesParsed: frames };
}

export async function listReplayableSessions(userId: string) {
  const poses = await prisma.racketPose.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      sessionId: true,
      createdAt: true,
      sampleCount: true,
      poseRateHz: true,
      summary: true,
      session: { select: { id: true, strokeCount: true, createdAt: true } },
    },
  });
  return poses;
}

export async function deleteSession(userId: string, sessionId: string) {
  const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } });
  if (!session || session.userId !== userId) {
    throw new ServiceError("جلسه تمرین یافت نشد", 404);
  }
  await prisma.detectedStroke.deleteMany({ where: { sessionId } });
  await prisma.performanceScore.deleteMany({ where: { sessionId } });
  await prisma.coachingInsight.deleteMany({ where: { sessionId } });
  await prisma.sensorBatch.deleteMany({ where: { sessionId } });
  await prisma.racketPose.deleteMany({ where: { sessionId } });
  await prisma.trainingSession.delete({ where: { id: sessionId } });
}

// ---------------------------------------------------------------------------
// Dashboard aggregates
// ---------------------------------------------------------------------------

export async function getDashboardStats(userId: string) {
  const [sessionCount, strokeAgg, lastSession, bestScore, recentScores] = await Promise.all([
    prisma.trainingSession.count({ where: { userId, status: "COMPLETED" } }),
    prisma.trainingSession.aggregate({
      where: { userId, status: "COMPLETED" },
      _sum: { strokeCount: true, durationSec: true },
    }),
    prisma.trainingSession.findFirst({
      where: { userId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      include: { scores: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    prisma.performanceScore.findFirst({
      where: { userId, overall: { not: null } },
      orderBy: { overall: "desc" },
    }),
    prisma.performanceScore.findMany({
      where: { userId, overall: { not: null } },
      orderBy: { createdAt: "asc" },
      take: 30,
      select: { overall: true, createdAt: true },
    }),
  ]);

  return {
    sessionCount,
    totalStrokes: strokeAgg._sum.strokeCount ?? 0,
    totalDurationSec: strokeAgg._sum.durationSec ?? 0,
    lastSession,
    bestScore: bestScore?.overall ?? null,
    recentScores,
  };
}
