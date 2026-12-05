/**
 * SMS delivery abstraction.
 *
 * This module NEVER fabricates a "sent" result. If no provider is configured via
 * environment variables it reports `configured: false` and does not pretend an
 * SMS went out. Because the platform has no contracted SMS gateway yet, the OTP
 * flow is architecture-ready but disabled: the UI clearly tells the user that
 * phone verification is not active.
 *
 * To activate, set the env vars documented in `.env.example`:
 *   SMS_PROVIDER        (e.g. "kavenegar")
 *   SMS_API_KEY         (provider credential)
 *   SMS_SENDER          (sender line number)
 * and implement/verify the `sendViaKavenegar` call.
 */

export interface SmsConfig {
  provider: string;
  apiKey: string;
  sender: string;
}

export interface SmsResult {
  configured: boolean;
  sent: boolean;
  error?: string;
}

export function getSmsConfig(): SmsConfig | null {
  const provider = process.env.SMS_PROVIDER?.trim();
  const apiKey = process.env.SMS_API_KEY?.trim();
  const sender = process.env.SMS_SENDER?.trim();
  if (!provider || !apiKey || !sender) return null;
  return { provider, apiKey, sender };
}

export function isSmsConfigured(): boolean {
  return getSmsConfig() !== null;
}

/**
 * Attempt to deliver a verification code. With no configured provider this
 * returns `{ configured:false, sent:false }` and MUST NOT be treated as success.
 */
export async function sendOtpSms(phone: string, code: string): Promise<SmsResult> {
  const cfg = getSmsConfig();
  if (!cfg) {
    return { configured: false, sent: false, error: "SMS_NOT_CONFIGURED" };
  }

  switch (cfg.provider) {
    case "kavenegar":
      return sendViaKavenegar(cfg, phone, code);
    default:
      // Unknown provider: refuse rather than silently dropping the message.
      return { configured: true, sent: false, error: `UNSUPPORTED_PROVIDER:${cfg.provider}` };
  }
}

/**
 * Kavenegar "verify/lookup" style send. Only runs when real credentials exist.
 * The message text contains only the code — no marketing.
 */
async function sendViaKavenegar(cfg: SmsConfig, phone: string, code: string): Promise<SmsResult> {
  try {
    const url = `https://api.kavenegar.com/v1/${encodeURIComponent(
      cfg.apiKey
    )}/verify/lookup.json?receptor=${encodeURIComponent(phone)}&token=${encodeURIComponent(
      code
    )}&template=ttswing-verify`;

    const res = await fetch(url, { method: "GET" });
    if (!res.ok) {
      return { configured: true, sent: false, error: `HTTP_${res.status}` };
    }
    return { configured: true, sent: true };
  } catch (err) {
    return { configured: true, sent: false, error: err instanceof Error ? err.message : "network_error" };
  }
}
