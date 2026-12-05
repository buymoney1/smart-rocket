import { randomInt } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { sendOtpSms, isSmsConfigured, type SmsResult } from "@/lib/sms/provider";

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_ATTEMPTS = 5;

export type OtpPurpose = "REGISTER" | "RESET";

export interface IssueOtpResult {
  /** Whether an SMS gateway is configured at all. When false nothing was sent. */
  configured: boolean;
  /** Whether a code was actually delivered. NEVER true without a real gateway. */
  sent: boolean;
  error?: string;
}

/**
 * Issue a fresh OTP for a phone number. Only creates a code record if an SMS
 * gateway is configured AND delivery succeeds — so we never hold a code the user
 * could not have received (which would be indistinguishable from fabrication).
 */
export async function issueOtp(phone: string, purpose: OtpPurpose): Promise<IssueOtpResult> {
  if (!isSmsConfigured()) {
    return { configured: false, sent: false, error: "SMS_NOT_CONFIGURED" };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

  // Invalidate any previous unconsumed codes for this phone+purpose.
  await prisma.otpCode.updateMany({
    where: { phone, purpose, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  await prisma.otpCode.create({
    data: {
      phone,
      purpose,
      codeHash: hashPassword(code),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    },
  });

  const result: SmsResult = await sendOtpSms(phone, code);
  if (!result.sent) {
    // Roll back the code we can't deliver so no orphan valid code lingers.
    await prisma.otpCode.updateMany({
      where: { phone, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    return { configured: true, sent: false, error: result.error ?? "SEND_FAILED" };
  }

  return { configured: true, sent: true };
}

export type VerifyOtpResult = "OK" | "INVALID" | "EXPIRED" | "TOO_MANY_ATTEMPTS" | "NOT_FOUND";

/** Verify and consume an OTP. Returns a discriminated status. */
export async function verifyOtp(
  phone: string,
  purpose: OtpPurpose,
  code: string
): Promise<VerifyOtpResult> {
  const record = await prisma.otpCode.findFirst({
    where: { phone, purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!record) return "NOT_FOUND";

  if (record.expiresAt.getTime() < Date.now()) {
    return "EXPIRED";
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    return "TOO_MANY_ATTEMPTS";
  }

  if (!verifyPassword(code, record.codeHash)) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return "INVALID";
  }

  await prisma.otpCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });
  return "OK";
}
