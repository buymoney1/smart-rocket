// Extracts aggregate reference statistics from the TTSWING dataset.
//
// The dataset stores per-swing tabular features (mean/var/rms/max/min/fft/psd/
// kurtosis/skewness/entropy) for 3 test modes. It does NOT contain raw waveforms
// or stroke-type labels, so only swing-level aggregate features can be benchmarked.
//
// Unit conversions (from TTSWING README):
//   acceleration:      value * (2 / 32768)     = g
//   angular velocity:  value * (250 / 32768)   = deg/s
//
// Output: data/reference-stats.json (traceable to TTSWING-main/dataset/TTSWING.csv)

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const ROOT = path.resolve(import.meta.dirname, "..");
const CSV_PATH = path.join(ROOT, "TTSWING-main", "dataset", "TTSWING.csv");
const OUT_PATH = path.join(ROOT, "data", "reference-stats.json");

const ACC_LSB_TO_G = 2 / 32768;
const GYRO_LSB_TO_DPS = 250 / 32768;

const MODE_LABELS = {
  0: "swing_in_air",
  1: "full_power_stroke",
  2: "stable_hitting",
};

// 0-based column indices matching the CSV header order.
const COL = {
  testmode: 2,
  a_max: 24,
  a_mean: 25,
  g_max: 27,
  g_mean: 28,
};

const METRICS = {
  peakAccelG: { col: COL.a_max, scale: ACC_LSB_TO_G, unit: "g" },
  meanAccelG: { col: COL.a_mean, scale: ACC_LSB_TO_G, unit: "g" },
  peakGyroDps: { col: COL.g_max, scale: GYRO_LSB_TO_DPS, unit: "dps" },
  meanGyroDps: { col: COL.g_mean, scale: GYRO_LSB_TO_DPS, unit: "dps" },
};

function round(v, dp = 4) {
  if (!Number.isFinite(v)) return null;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function computeStats(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) {
    return { count: 0, mean: null, median: null, std: null, min: null, max: null, p10: null, p25: null, p75: null, p90: null };
  }
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const variance = sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  const pick = (p) => sorted[Math.min(n - 1, Math.max(0, Math.round((p / 100) * (n - 1))))];
  return {
    count: n,
    mean: round(mean),
    median: round(pick(50)),
    std: round(Math.sqrt(variance)),
    min: round(sorted[0]),
    max: round(sorted[n - 1]),
    p10: round(pick(10)),
    p25: round(pick(25)),
    p75: round(pick(75)),
    p90: round(pick(90)),
  };
}

async function main() {
  const rl = readline.createInterface({
    input: fs.createReadStream(CSV_PATH, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  // mode -> metric -> number[]
  const data = new Map();
  const ensureMode = (mode) => {
    if (!data.has(mode)) {
      const m = {};
      for (const name of Object.keys(METRICS)) m[name] = [];
      data.set(mode, m);
    }
    return data.get(mode);
  };

  let header = true;
  let rows = 0;
  const playerIds = new Set();

  for await (const line of rl) {
    if (!line) continue;
    if (header) { header = false; continue; }
    const cells = line.split(",");
    if (cells.length < 46) continue;

    const mode = Number(cells[COL.testmode]);
    if (!Number.isFinite(mode)) continue;
    playerIds.add(cells[0]);

    const bucket = ensureMode(mode);
    for (const [name, cfg] of Object.entries(METRICS)) {
      const raw = Number(cells[cfg.col]);
      if (Number.isFinite(raw)) bucket[name].push(raw * cfg.scale);
    }
    rows++;
  }

  const modes = {};
  for (const [mode, metrics] of [...data.entries()].sort((a, b) => a[0] - b[0])) {
    const label = MODE_LABELS[mode] ?? `mode_${mode}`;
    modes[label] = { mode, metrics: {} };
    for (const [name, values] of Object.entries(metrics)) {
      modes[label].metrics[name] = {
        unit: METRICS[name].unit,
        ...computeStats(values),
      };
    }
  }

  const output = {
    source: "TTSWING-main/dataset/TTSWING.csv",
    generatedAt: new Date().toISOString(),
    datasetInfo: {
      rows,
      uniquePlayers: playerIds.size,
      modes: MODE_LABELS,
      note:
        "Aggregate per-swing features only. No raw waveforms and no stroke-type labels " +
        "(forehand/backhand) exist in the source data. Comparisons are limited to " +
        "peak/mean acceleration and angular velocity per swing.",
    },
    unitConversions: {
      acceleration: "LSB/G * (2/32768) => g",
      angularVelocity: "LSB/deg_s * (250/32768) => deg/s",
    },
    modes,
    overall: {},
  };

  // Overall stats across all modes.
  const all = {};
  for (const name of Object.keys(METRICS)) all[name] = [];
  for (const metrics of data.values()) {
    for (const name of Object.keys(METRICS)) all[name].push(...metrics[name]);
  }
  for (const [name, values] of Object.entries(all)) {
    output.overall[name] = { unit: METRICS[name].unit, ...computeStats(values) };
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2));
  console.log(`Wrote ${OUT_PATH}`);
  console.log(`Rows: ${rows}, players: ${playerIds.size}, modes: ${Object.keys(modes).join(", ")}`);
  for (const [name, s] of Object.entries(output.overall)) {
    console.log(`  ${name}: mean=${s.mean} ${s.unit} std=${s.std} n=${s.count}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
