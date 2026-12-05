# TTSWING_HARDWARE_LIMITATIONS

Physical and protocol limits of the smart racket sensor and how they constrain what
the platform can honestly report.

## 1. BLE packet format (authoritative)

From `lib/racketBle.ts`:

- **Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
- **Characteristic UUID:** `beb5483e-36e1-4688-b7f5-ea07361b26a8`
- **Packet size:** 16 bytes, little-endian, `struct __attribute__((packed))`:

| Bytes | Field | Type |
|---|---|---|
| 0..3 | `timestamp_ms` | uint32 LE |
| 4..5 | `ax` | int16 LE |
| 6..7 | `ay` | int16 LE |
| 8..9 | `az` | int16 LE |
| 10..11 | `gx` | int16 LE |
| 12..13 | `gy` | int16 LE |
| 14..15 | `gz` | int16 LE |

- Packets shorter than 16 bytes are rejected by the parser.

## 2. Scale factors and sensor ranges

| Sensor | Range | Scale used | Physical range |
|---|---|---|---|
| Accelerometer | ±16 g | `2048 LSB/g` (`ACCEL_LSB_PER_G`) | ±16 g |
| Gyroscope | ±2000 dps | `16.384 LSB/dps` (`GYRO_LSB_PER_DPS`) | ±2000 dps |

**Implication:** any sample at/above these limits is **saturated** and clipped. The
pipeline flags `ACCEL_SATURATED` (≥15.5 g) and `GYRO_SATURATED` (≥1980 dps) per
stroke and surfaces `health.saturated` for the session. Saturated strokes have lower
trustworthy peak values.

## 3. Timestamp limitations

- Timestamp is a **uint32 millisecond counter** from the firmware: it wraps every
  ~49.7 days and is **monotonic relative to device boot**, not wall-clock.
- The client maps samples onto a session-relative millisecond timeline. Absolute
  wall-clock reconstruction is not attempted.
- Clock drift vs the host and BLE jitter mean the **effective sampling rate is
  estimated** post-hoc (`analyzeHealth` computes `estimatedRateHz`), not assumed exact.

## 4. Sampling rate & packet loss

- Nominal ~200 Hz (configurable), but BLE notifications can be dropped.
- The platform **estimates packet loss** and largest gap from the timestamp stream
  rather than trusting a fixed rate. This is reported as "estimated" data quality,
  not a hardware guarantee.

## 5. What the sensor physically cannot measure

Because the IMU sits in the racket grip and only measures **3-axis accel + 3-axis
gyro**:

- ❌ No absolute position/translation → **no racket linear speed in m/s**.
- ❌ No magnetometer in the current packet → **heading/yaw drift**; orientation is
  relative/6-axis (complementary filter), not global.
- ❌ No ball, table, or contact sensing → **cannot detect ball contact vs shadow
  swing** with certainty; the detector uses acceleration/gyro confirmation, not
  contact truth.
- ❌ No ball spin, ball speed, or contact point.
- ❌ No biomechanical joint angles (elbow/wrist/shoulder) — only racket kinematics.

## 6. Orientation estimation choices

Given the 6-axis (no magnetometer) data, the platform uses a **complementary filter**
(gyro-integrated short term + accelerometer gravity correction long term). Madgwick /
Mahony were evaluated conceptually but are not used because they also assume a
magnetometer for full 9-axis fusion or a known magnetic reference, which this packet
does not provide. Yaw remains relative.

## 7. Calibration limits

- Static (stationary) calibration can estimate **gyro bias** and **accelerometer bias
  at rest** (gravity reference).
- Dynamic cross-axis misalignment cannot be fully removed without a mechanical jig.
- Drift is monitored but not eliminated; long sessions should be recalibrated.

## 8. Firmware / protocol constraints (do not change without approval)

Changing the packet layout, UUIDs, scale factors, or sample rate is a **protocol-level
change** and must not be done without explicit product approval, since it affects every
deployed racket. The current implementation treats the 16-byte format above as fixed.

## 9. Real-time 3D racket orientation (`lib/sensor/orientation3d.ts`)

A realistic 3D racket model is driven live by the IMU, and stored `RacketPose`
orientation series can be replayed. The following limits are enforced in the UI and
code, and must not be overstated:

- **Filter choice — complementary filter** (`stepFilter`, `alpha = 0.98`). It fuses
gyro-integrated short-term motion with accelerometer gravity correction. Madgwick /
Mahony were considered but rejected: without a magnetometer they do not resolve yaw
either, and add tuning/initialisation risk. Complementary is transparent and stable.
- **Yaw is relative and drifts.** The 16-byte packet has no magnetometer, so absolute
  heading cannot be observed. The integrated yaw is displayed as “Yaw تخمینی”
  (estimated), never as absolute body heading.
- **Linear acceleration corrupts roll/pitch during fast swings** (gravity estimate is
  perturbed). Each frame carries a `confidence` in [0,1]; the session gets a
  `quality` label: `RELIABLE` (mean ≥ 0.7), `DEGRADED` (≥ 0.45), else `UNRELIABLE`.
  The UI shows the value, a confidence bar, and switches to “غیرقابل اتکا” on low
  quality instead of pretending precision.
- **Gyro saturation** (≥ 1980 dps) is flagged per frame (`gyroSaturated`) and summed
  as `saturationFraction`; saturated sessions are labelled and their peaks are
  untrustworthy.
- **Racket-relative ≠ body-relative.** The IMU reports the racket’s orientation
  relative to gravity, not the player’s arm/body. The system makes no claim about
  wrist, elbow, or full-body technique from racket orientation alone.
- **Calibration**: a 1.5 s still-hold estimates gyro bias, which is subtracted live.
  Drift is reduced, not eliminated; recalibrate before long sessions.
- **Replay storage**: orientation frames are down-sampled to ~20 Hz, one `RacketPose`
  document per session (never one document per frame), preserving the first/last
  frame, to stay well under MongoDB’s 16 MB document limit.

### Reference orientation — UNAVAILABLE (by design)

The `TTSWING-main` dataset contains **no ground-truth racket orientation** (no
roll/pitch/yaw, no quaternions) — only per-swing magnitude aggregates. Therefore the
angle-comparison panel reports **“Reference Unavailable”** and never fabricates a
reference angle. `ReferenceOrientation` is the extension point: when a labelled
dataset with per-stroke-type, per-phase racket angles is imported, real comparisons
(and the reference model overlay in replay) activate automatically.
