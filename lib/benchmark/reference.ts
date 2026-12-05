import referenceJson from "@/data/reference-stats.json";

export interface StatBlock {
  unit: string;
  count: number;
  mean: number | null;
  median: number | null;
  std: number | null;
  min: number | null;
  max: number | null;
  p10: number | null;
  p25: number | null;
  p75: number | null;
  p90: number | null;
}

export interface ModeStats {
  mode: number;
  metrics: {
    peakAccelG: StatBlock;
    meanAccelG: StatBlock;
    peakGyroDps: StatBlock;
    meanGyroDps: StatBlock;
  };
}

export interface ReferenceStats {
  source: string;
  generatedAt: string;
  datasetInfo: {
    rows: number;
    uniquePlayers: number;
    modes: Record<string, string>;
    note: string;
  };
  unitConversions: Record<string, string>;
  modes: Record<string, ModeStats>;
  overall: {
    peakAccelG: StatBlock;
    meanAccelG: StatBlock;
    peakGyroDps: StatBlock;
    meanGyroDps: StatBlock;
  };
}

export const REFERENCE_STATS = referenceJson as unknown as ReferenceStats;

export const REFERENCE_VERSION = "ttswing-main-2025";

export type MetricKey = "peakAccelG" | "meanAccelG" | "peakGyroDps" | "meanGyroDps";

export const METRIC_LABELS_FA: Record<MetricKey, string> = {
  peakAccelG: "اوج شتاب (g)",
  meanAccelG: "میانگین شتاب (g)",
  peakGyroDps: "اوج سرعت زاویه‌ای (deg/s)",
  meanGyroDps: "میانگین سرعت زاویه‌ای (deg/s)",
};

/** Centroid vectors per swing mode, used by the nearest-centroid classifier. */
export function getModeCentroids() {
  const out: Record<string, { label: string; vector: number[]; mode: number }> = {};
  for (const [label, block] of Object.entries(REFERENCE_STATS.modes)) {
    out[label] = {
      label,
      mode: block.mode,
      vector: [
        block.metrics.peakAccelG.mean ?? 0,
        block.metrics.meanAccelG.mean ?? 0,
        block.metrics.peakGyroDps.mean ?? 0,
        block.metrics.meanGyroDps.mean ?? 0,
      ],
    };
  }
  return out;
}

/** Standard deviations used to standardise distances across metrics. */
export function getOverallStd(): number[] {
  const o = REFERENCE_STATS.overall;
  return [
    o.peakAccelG.std ?? 1,
    o.meanAccelG.std ?? 1,
    o.peakGyroDps.std ?? 1,
    o.meanGyroDps.std ?? 1,
  ].map((s) => (s && s > 0 ? s : 1));
}
