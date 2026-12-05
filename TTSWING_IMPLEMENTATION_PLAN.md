# TTSWING_IMPLEMENTATION_PLAN

Phase-by-phase build plan and **honest current status** for the TTSwing platform.
Status legend: **COMPLETED** · **PARTIAL** · **BLOCKED** · **NOT STARTED**.

---

## PHASE 0 — Project & Reference Audit  →  COMPLETED

- Audited the existing Next.js app and the `TTSWING-main` reference folder.
- Produced: `TTSWING_REFERENCE_DATA_AUDIT.md`, `TTSWING_DATA_COMPATIBILITY.md`,
  `TTSWING_HARDWARE_LIMITATIONS.md`, this file.
- Key finding: reference has **per-swing aggregates + 3 swing modes only**; **no
  stroke-type labels**. This drives the honesty constraints elsewhere.

## PHASE 1 — Database & User System  →  COMPLETED

- MongoDB Atlas + Prisma (custom `User`, `PlayerProfile`, `Account`-free custom JWT
  auth via `jose`, bcrypt passwords).
- Register / login / logout server actions; protected `(app)` layout via `requireUser`.
- Profile edit (`lib/profile/actions.ts` + `components/profile/profile-form.tsx`).
- Strict per-user isolation: every service function checks `userId`; ownership
  enforced server-side; never trusts a front-end user id.
- Seeded admin user + reference meta + algorithm version.

## PHASE 2 — Device & Sensor Foundation  →  COMPLETED

- `RacketDevice` CRUD (API + service), one-owner device binding.
- BLE connect via Web Bluetooth (`live-monitor.tsx`), 16-byte packet parser, unit
  conversion to g / dps.
- Batch storage (`SensorBatch`) bounded for MongoDB; `addBatch`/`finishSession`.
- Sensor health (`analyzeHealth`): estimated rate, packet loss, gaps, saturation.

## PHASE 3 — Motion Intelligence  →  COMPLETED

- Filtering (moving average / low-pass), calibration (static bias), complementary
  orientation (6-axis).
- Adaptive-threshold stroke detection with hysteresis + refractory + accel confirm.
- Feature extraction (peak/mean/rms accel & gyro, jerk, smoothness, duration).
- **Swing-mode** nearest-centroid classification (3 modes) with honest confidence.
- Unit tests cover parsing, filtering, detection, features, health, classification,
  scoring, comparison, full pipeline (**14 tests passing**).

## PHASE 4 — Reference Benchmark  →  COMPLETED

- `scripts/build-reference-stats.mjs` → `data/reference-stats.json` from the real CSV
  (97,350 rows, 93 players).
- `compareToReference`: z-score, percentile, abs/percent difference, status
  (`ESTIMATED` / `INSUFFICIENT_DATA`), capped confidence.
- Benchmark page + comparison table + bar chart.

## PHASE 5 — Performance Analytics  →  COMPLETED

- 0–100 scoring with **documented formulas** (`lib/analytics/scoring.ts`); forehand/
  backhand/serve intentionally `null` (no labels).
- Analysis page (radar + component bars + mode distribution).
- Progress page (score trend, personal records).
- Score details + algorithm version persisted per session for reproducibility.

## PHASE 6 — AI Coach  →  COMPLETED (rule-based, LLM-independent)

- Deterministic `generateInsights` from real scores + comparisons; measurable,
  data-linked exercises (sets/reps/rest/success criteria/reevaluate-in-days).
- Coach page groups strengths / weaknesses / recommendations.
- No numeric result depends on an LLM; optional LLM phrasing can be added later
  without touching the math.

## PHASE 7 — Product Experience  →  COMPLETED

- Landing, auth, dashboard, live monitor, sessions list + detail, analysis, benchmark,
  coach, progress, profile & devices, admin dashboard.
- RTL Persian UI, Tailwind, Lucide, Sonner; Recharts visualisations; responsive.
- `npm run build` succeeds; `tsc --noEmit` clean; tests green.

## PHASE 8 — Phone Auth & Real-time 3D Biomechanics  →  PARTIAL (see breakdown)

### 8a. Phone-number authentication  →  COMPLETED (SMS verification PARTIAL)

- Register/login by **mobile number** (`normalizePhone` → canonical `09XXXXXXXXX`, one
  owner enforced in the service layer); legacy email accounts still log in
  (`loginAction` accepts phone **or** email).
- Forgot/reset password via phone; server-side validation with Zod; Sonner toasts.
- `OtpCode` model + `lib/auth/otp.ts` (bcrypt-hashed 6-digit, 5 min TTL, max 5
  attempts) and `lib/sms/provider.ts` are **architecture-ready but DISABLED** — with no
  SMS gateway configured the UI shows phone verification as *inactive* and an SMS is
  **never faked or logged as sent**. Activate via `.env.example` vars
  (`SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER`).
- DB migration preserves existing users (synthetic `email` kept required for phone-
  only signups).

### 8b. Real-time 3D racket  →  COMPLETED (reference comparison BLOCKED)

- Realistic R3F/Three.js racket model (blade, wood, red/black rubber, handle, cap,
  +Z normal indicator) driven live by a **complementary-filter** quaternion
  (`lib/sensor/orientation3d.ts`), with calibration, confidence, and quality labels.
- New page `app/(app)/racket-3d` + sidebar entry «تحلیل سه‌بعدی»: live BLE viewport,
  roll/pitch/yaw readout, confidence bar, angle-vs-time chart, per-frame insights,
  scientific-limitations card.
- **Replay**: `finishSession` computes orientation and stores a down-sampled (20 Hz)
  `RacketPose` per session; the page replays stored sessions with play/pause, speed,
  and seek.
- **Reference angle comparison — BLOCKED** by missing orientation ground truth in the
  dataset. UI shows “Reference Unavailable”; `ReferenceOrientation` + `orientation-
  reference.ts` are the wired extension point.
- Tests added: `tests/orientation3d.test.ts`, `tests/phone.test.ts` (quaternion math,
  static→RELIABLE, saturation→UNRELIABLE, downsampling; phone normalization).
  Full suite: **34 tests passing**.

---

## Known PARTIAL / follow-ups (honesty)

1. **Stroke-type scores (forehand/backhand/serve) — BLOCKED** by missing labels in the
   reference data. UI shows "Insufficient Data". Needs a labelled stroke-type dataset.
2. **Async processing job queue — NOT STARTED.** `finishSession` processes inline;
   fine for current session sizes. A queue is advisable for very large sessions.
3. **Raw waveform export / personal data export — PARTIAL** (data is stored; a
   dedicated export endpoint is not yet built).
4. **LLM narration layer — NOT STARTED** (intentionally optional; engine is complete
   without it).
5. **Frontend chart downsampling** — implemented by capping points (take: 30–60);
   true decimation for >thousands of points can be added if needed.
6. **Phone OTP delivery — BLOCKED** pending a real SMS gateway contract. The OTP
   verification flow is built and safe (never fakes sends) but phone numbers show as
   *unverified* until a provider is configured.
7. **Reference racket-angle comparison / reference-model overlay — BLOCKED** by the
   absence of orientation ground truth in `TTSWING-main`. Wiring is complete; importing
   a labelled orientation dataset into `ReferenceOrientation` enables it.
8. **Orientation accuracy — estimated, not calibrated** against a ground-truth rig.
   Confidence and quality labels are honest proxies; true angular error would require a
   motion-capture comparison.

## Non-negotiables honoured

Real Atlas DB · Prisma-only DB access · per-user isolation · secrets only in env ·
Tailwind/Lucide/Sonner · RTL/responsive · no fabricated reference data · all math has
formula+unit · raw sensor data preserved · server-side authz · algorithms independent
of LLM · build passes.
