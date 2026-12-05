"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, KeyRound, Send, ShieldAlert } from "lucide-react";
import {
  forgotPasswordAction,
  resetPasswordAction,
  type AuthActionResult,
} from "@/lib/auth/actions";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-slate-900/60 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-emerald-500/60";

export function ForgotPasswordForm() {
  const [step, setStep] = useState<"request" | "reset">("request");
  const [phone, setPhone] = useState("");
  const [smsConfigured, setSmsConfigured] = useState<boolean | null>(null);

  const [reqState, reqAction, reqPending] = useActionState<AuthActionResult | undefined, FormData>(
    forgotPasswordAction,
    undefined
  );
  const [resetState, resetAction, resetPending] = useActionState<
    AuthActionResult | undefined,
    FormData
  >(resetPasswordAction, undefined);

  useEffect(() => {
    if (!reqState) return;
    if (reqState.error) toast.error(reqState.error);
    if (reqState.message) toast.info(reqState.message);
    if (typeof reqState.configured === "boolean") setSmsConfigured(reqState.configured);
    // If the gateway is configured and the request succeeded, advance to reset.
    if (reqState.success && reqState.configured) setStep("reset");
  }, [reqState]);

  useEffect(() => {
    if (!resetState) return;
    if (resetState.error) toast.error(resetState.error);
    if (resetState.success) toast.success(resetState.message ?? "رمز عبور تغییر کرد");
  }, [resetState]);

  return (
    <div className="space-y-4">
      {smsConfigured === false && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-200">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            سرویس پیامک هنوز به پلتفرم متصل نشده است. بازیابی رمز با کد پیامکی پس از فعال‌سازی
            سرویس پیامکی در دسترس قرار می‌گیرد. (این وضعیت عمداً شفاف نمایش داده می‌شود و هیچ
            پیامک یا کد جعلی ارسال نمی‌شود.)
          </span>
        </div>
      )}

      {step === "request" ? (
        <form action={reqAction} className="space-y-4">
          <div>
            <label htmlFor="phone" className="mb-1 block text-xs text-slate-400">
              شماره موبایل حساب
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              dir="ltr"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
              placeholder="09123456789"
            />
          </div>
          <button
            type="submit"
            disabled={reqPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {reqPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            ارسال کد تأیید
          </button>
        </form>
      ) : (
        <form action={resetAction} className="space-y-4">
          <div>
            <label htmlFor="phone-r" className="mb-1 block text-xs text-slate-400">
              شماره موبایل
            </label>
            <input
              id="phone-r"
              name="phone"
              type="tel"
              dir="ltr"
              required
              defaultValue={phone}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="code" className="mb-1 block text-xs text-slate-400">
              کد تأیید پیامکی (۶ رقم)
            </label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              dir="ltr"
              required
              maxLength={6}
              className={inputClass}
              placeholder="------"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-xs text-slate-400">
              رمز عبور جدید
            </label>
            <input
              id="password"
              name="password"
              type="password"
              dir="ltr"
              minLength={8}
              required
              className={inputClass}
              placeholder="••••••••"
            />
          </div>
          <div>
            <label htmlFor="confirmPassword" className="mb-1 block text-xs text-slate-400">
              تکرار رمز عبور جدید
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              dir="ltr"
              minLength={8}
              required
              className={inputClass}
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={resetPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {resetPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            تغییر رمز عبور
          </button>
          <button
            type="button"
            onClick={() => setStep("request")}
            className="w-full text-center text-xs text-slate-500 hover:text-slate-300"
          >
            بازگشت
          </button>
        </form>
      )}

      <p className="text-center text-xs text-slate-500">
        <Link href="/login" className="text-emerald-400 hover:underline">
          بازگشت به ورود
        </Link>
      </p>
    </div>
  );
}
