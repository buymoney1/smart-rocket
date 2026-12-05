"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSessionToken, setSessionCookie, clearSessionCookie } from "@/lib/auth/session";
import {
  registerPhoneSchema,
  loginPhoneSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validation/schemas";
import { normalizePhone, syntheticEmailForPhone } from "@/lib/phone";
import { issueOtp, verifyOtp } from "@/lib/auth/otp";
import { isSmsConfigured } from "@/lib/sms/provider";

export interface AuthActionResult {
  error?: string;
  success?: boolean;
  message?: string;
  /** For OTP-related flows: whether an SMS gateway is configured. */
  configured?: boolean;
}

// ---------------------------------------------------------------------------
// Registration (phone + password)
// ---------------------------------------------------------------------------

export async function registerAction(
  _prev: AuthActionResult | undefined,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = registerPhoneSchema.safeParse({
    phone: formData.get("phone"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "اطلاعات نامعتبر است" };
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) {
    return { error: "شماره موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹)" };
  }

  // Application-level uniqueness (MongoDB sparse-unique limitation on optional
  // fields means we enforce this here rather than via a DB unique index).
  const existing = await prisma.user.findFirst({ where: { phoneNumber: phone } });
  if (existing) {
    return { error: "این شماره موبایل قبلاً ثبت شده است" };
  }

  const user = await prisma.user.create({
    data: {
      phoneNumber: phone,
      phoneVerified: false,
      email: syntheticEmailForPhone(phone),
      name: `بازیکن ${phone.slice(-4)}`,
      passwordHash: hashPassword(parsed.data.password),
      profile: { create: { fullName: `بازیکن ${phone.slice(-4)}` } },
    },
    select: { id: true, email: true, role: true },
  });

  const token = await createSessionToken({ id: user.id, email: user.email, role: user.role });
  await setSessionCookie(token);
  redirect("/dashboard");
}

// ---------------------------------------------------------------------------
// Login (phone OR legacy email + password)
// ---------------------------------------------------------------------------

export async function loginAction(
  _prev: AuthActionResult | undefined,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = loginPhoneSchema.safeParse({
    phone: formData.get("phone"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "اطلاعات نامعتبر است" };
  }

  const identifier = parsed.data.phone.trim();
  const phone = normalizePhone(identifier);

  // Resolve by phone when possible; otherwise fall back to a legacy email login
  // so pre-existing email accounts keep working.
  const user = phone
    ? await prisma.user.findFirst({
        where: { phoneNumber: phone },
        select: { id: true, email: true, role: true, passwordHash: true },
      })
    : await prisma.user.findUnique({
        where: { email: identifier.toLowerCase() },
        select: { id: true, email: true, role: true, passwordHash: true },
      });

  // Uniform error to avoid leaking whether the account exists.
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return { error: "شماره موبایل یا رمز عبور اشتباه است" };
  }

  const token = await createSessionToken({ id: user.id, email: user.email, role: user.role });
  await setSessionCookie(token);
  redirect("/dashboard");
}

// ---------------------------------------------------------------------------
// Forgot password (request OTP) & reset password (verify OTP)
// ---------------------------------------------------------------------------

export async function forgotPasswordAction(
  _prev: AuthActionResult | undefined,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse({ phone: formData.get("phone") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "شماره موبایل نامعتبر است" };
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) {
    return { error: "شماره موبایل معتبر نیست" };
  }

  if (!isSmsConfigured()) {
    return {
      configured: false,
      message:
        "سرویس پیامک هنوز به پلتفرم متصل نشده است؛ بنابراین ارسال کد تأیید ممکن نیست. پس از فعال‌سازی سرویس، بازیابی رمز با کد پیامکی انجام می‌شود.",
    };
  }

  // Do not reveal whether the phone exists; only issue an OTP if it does, but
  // return the same success message either way.
  const user = await prisma.user.findFirst({ where: { phoneNumber: phone }, select: { id: true } });
  if (user) {
    const res = await issueOtp(phone, "RESET");
    if (!res.sent) {
      return {
        configured: true,
        message: "ارسال پیامک با خطا مواجه شد. لطفاً چند لحظه بعد دوباره تلاش کنید.",
      };
    }
  }

  return {
    configured: true,
    success: true,
    message: "اگر این شماره ثبت شده باشد، کد تأیید برای شما پیامک شد.",
  };
}

export async function resetPasswordAction(
  _prev: AuthActionResult | undefined,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = resetPasswordSchema.safeParse({
    phone: formData.get("phone"),
    code: formData.get("code"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "اطلاعات نامعتبر است" };
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) {
    return { error: "شماره موبایل معتبر نیست" };
  }

  const status = await verifyOtp(phone, "RESET", parsed.data.code);
  if (status !== "OK") {
    const messages: Record<string, string> = {
      INVALID: "کد تأیید اشتباه است",
      EXPIRED: "کد تأیید منقضی شده است؛ دوباره درخواست دهید",
      TOO_MANY_ATTEMPTS: "تلاش‌های ناموفق زیاد بود؛ دوباره درخواست دهید",
      NOT_FOUND: "کد تأیید فعالی یافت نشد؛ ابتدا درخواست بازیابی دهید",
    };
    return { error: messages[status] ?? "کد تأیید نامعتبر است" };
  }

  const user = await prisma.user.findFirst({ where: { phoneNumber: phone }, select: { id: true } });
  if (!user) {
    return { error: "کاربری با این شماره یافت نشد" };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(parsed.data.password) },
  });

  return { success: true, message: "رمز عبور با موفقیت تغییر کرد. اکنون می‌توانید وارد شوید." };
}

export async function logoutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}
