# TTSWING_DATA_COMPATIBILITY

How the **product racket** (live IMU stream) maps onto the **TTSWING-main reference**
dataset, and which comparisons are honestly possible.

## 1. Two data sources, two very different shapes

| Aspect | Reference (TTSWING-main) | Product (live racket) |
|---|---|---|
| Data form | Per-swing **aggregate features** (mean/var/rms/max/min/fft…) | **Raw waveforms** at ~200 Hz (per-sample accel + gyro) |
| Rows | 97,350 swings | per-session sample batches → detected strokes |
| Labels | swing mode (3), demographics | none (stroke type unknown) |
| Accel unit | LSB/G → ×2/32768 → g | already g (firmware-scaled, see BLE parser) |
| Gyro unit | LSB/deg/s → ×250/32768 → dps | already dps |
| Hardware range | 9-axis grip IMU (study device) | product racket, ±16 g / ±2000 dps |
| Sampling documented | unknown exact Hz (aggregated) | ~200 Hz (configurable) |

## 2. Feature correspondence

To compare at all, the product pipeline reduces each detected stroke to the **same
per-swing aggregates** the reference exposes:

| Reference feature | Product source | Comparable? |
|---|---|---|
| `a_max` (peak accel) | `peakAccelG` per stroke | ✅ g |
| `a_mean` (mean accel) | `meanAccelG` per stroke | ✅ g |
| `g_max` (peak angular velocity) | `peakGyroDps` per stroke | ✅ dps |
| `g_mean` (mean angular velocity) | `meanGyroDps` per stroke | ✅ dps |
| `ax/ay/az_mean`, per-axis | available but axis frames differ | ⚠️ axis alignment unspecified in reference |
| `*_var`, `*_rms` | computable | ⚠️ not surfaced in v1 comparison |
| `fft`, `psd`, `kurt`, `skew`, `entropy` | not computed in v1 | ❌ not compared |
| `testmode` label | product has `strokeType` via nearest-centroid | ⚠️ different semantics |

**v1 comparison set (implemented):** `peakAccelG`, `meanAccelG`, `peakGyroDps`,
`meanGyroDps` — the four metrics whose **definition and unit are identical**.

## 3. Compatibility status per metric

| Status | Meaning in code | Used when |
|---|---|---|
| `VALID` | Same definition/unit/conditions | (reserved; not emitted in v1) |
| `ESTIMATED` | Comparable but hardware/sampling differ | default for a resolved comparison |
| `INSUFFICIENT_DATA` | Too few strokes (< 5) | short sessions |
| `NOT_COMPATIBLE` | Different definition/unit | e.g. stroke-type scores |

In v1 every resolved live comparison is **`ESTIMATED`**, never `VALID`, because the
hardware and sampling rate differ from the study. Confidence is capped at **0.75**
even with many strokes.

## 4. Axis frame caveat

The reference does not document a fixed sensor mounting orientation relative to the
racket handle across players. The product's per-axis signals are therefore **not**
compared axis-by-axis to the reference; only **magnitude-derived per-swing peaks and
means** are compared, which are orientation-tolerant.

## 5. Label mismatch (critical)

The reference's only label is **swing mode** (in-air / full-power / stable), not
stroke technique. Therefore:

- The product's `strokeType` is a **swing-mode** nearest-centroid label, using the
  same three mode centroids — consistent semantics.
- The product **does not** emit forehand/backhand/serve labels or scores. Those UI
  fields render **"داده ناکافی" (Insufficient Data)** until a labelled stroke-type
  model exists.

## 6. What must never be claimed

- Actual racket linear speed (m/s), ball speed, ball spin, or contact point — not
  measurable from either dataset as released.
- Exact axis-specific biomechanics (elbow/wrist angles) — not derivable from racket
  IMU alone.

## 7. Traceability

Comparisons in a session store the full `MetricComparison[]` (player value, reference
mean/std/p10/p90, z-score, percentile, status, confidence) inside
`PerformanceScore.details.comparisons`, tied to `algorithmVersion`, so historical
sessions remain reproducible with their own algorithm version and reference version
(`ttswing-main-2025`).
