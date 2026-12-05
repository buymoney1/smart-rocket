import { z } from "zod";

// --------------------------- Auth -----------------------------------------

export const registerSchema = z.object({
  name: z.string().trim().min(2, "نام باید حداقل ۲ حرف باشد").max(60),
  email: z.email("ایمیل معتبر نیست"),
  password: z
    .string()
    .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد")
    .max(128, "رمز عبور خیلی طولانی است"),
});

export const loginSchema = z.object({
  email: z.email("ایمیل معتبر نیست"),
  password: z.string().min(1, "رمز عبور را وارد کنید"),
});

// --------------------------- Phone auth -----------------------------------
// Raw phone is normalised in the action layer via normalizePhone(); here we only
// require a non-empty string and validate that it *can* be normalised.
const phoneInput = z
  .string()
  .trim()
  .min(1, "شماره موبایل را وارد کنید");

export const registerPhoneSchema = z
  .object({
    phone: phoneInput,
    password: z
      .string()
      .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد")
      .max(128, "رمز عبور خیلی طولانی است"),
    confirmPassword: z.string().min(1, "تکرار رمز عبور را وارد کنید"),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "رمز عبور و تکرار آن یکسان نیستند",
    path: ["confirmPassword"],
  });

export const loginPhoneSchema = z.object({
  phone: phoneInput,
  password: z.string().min(1, "رمز عبور را وارد کنید"),
});

export const forgotPasswordSchema = z.object({
  phone: phoneInput,
});

export const resetPasswordSchema = z
  .object({
    phone: phoneInput,
    code: z.string().trim().regex(/^\d{6}$/, "کد تأیید باید ۶ رقم باشد"),
    password: z
      .string()
      .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد")
      .max(128, "رمز عبور خیلی طولانی است"),
    confirmPassword: z.string().min(1, "تکرار رمز عبور را وارد کنید"),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "رمز عبور و تکرار آن یکسان نیستند",
    path: ["confirmPassword"],
  });

// --------------------------- Profile --------------------------------------

export const PLAYING_HANDS = ["RIGHT", "LEFT"] as const;
export const PLAYING_LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "PRO"] as const;
export const PLAYING_STYLES = ["OFFENSIVE", "DEFENSIVE", "ALLROUND"] as const;

export const profileSchema = z.object({
  fullName: z.string().trim().max(80).optional().or(z.literal("")),
  username: z.string().trim().max(40).optional().or(z.literal("")),
  country: z.string().trim().max(60).optional().or(z.literal("")),
  playingHand: z.enum(PLAYING_HANDS).optional().or(z.literal("")),
  playingLevel: z.enum(PLAYING_LEVELS).optional().or(z.literal("")),
  playingStyle: z.enum(PLAYING_STYLES).optional().or(z.literal("")),
  experienceYears: z.coerce.number().int().min(0).max(80).optional(),
  preferredFrequencyPerWeek: z.coerce.number().int().min(0).max(14).optional(),
});

// --------------------------- Devices --------------------------------------

export const deviceSchema = z.object({
  deviceId: z.string().trim().min(1, "شناسه دستگاه لازم است").max(120),
  name: z.string().trim().min(1, "نام دستگاه لازم است").max(80),
  model: z.string().trim().max(80).optional().or(z.literal("")),
  firmwareVersion: z.string().trim().max(40).optional().or(z.literal("")),
  hardwareVersion: z.string().trim().max(40).optional().or(z.literal("")),
  sensorModel: z.string().trim().max(80).optional().or(z.literal("")),
  samplingRateHz: z.coerce.number().int().min(1).max(2000).optional(),
});

// --------------------------- Sessions -------------------------------------

export const startSessionSchema = z.object({
  deviceRecordId: z.string().optional(),
  samplingRateHz: z.coerce.number().int().min(1).max(2000).default(200),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

// One sample in physical units (g and deg/s). Timestamp in ms.
export const sampleSchema = z.object({
  t: z.number().finite(),
  ax: z.number().finite(),
  ay: z.number().finite(),
  az: z.number().finite(),
  gx: z.number().finite(),
  gy: z.number().finite(),
  gz: z.number().finite(),
});

export const batchSchema = z.object({
  samples: z.array(sampleSchema).min(1).max(20000),
  startTimestampMs: z.number().finite(),
  endTimestampMs: z.number().finite(),
  samplingRateHz: z.coerce.number().int().min(1).max(2000),
});

export const finishSessionSchema = z.object({
  durationSec: z.number().finite().min(0).optional(),
  sampleCount: z.number().int().min(0).optional(),
});
