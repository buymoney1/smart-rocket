"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, UserPlus } from "lucide-react";
import { registerAction, type AuthActionResult } from "@/lib/auth/actions";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-slate-900/60 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-emerald-500/60";

export function RegisterForm() {
  const [state, formAction, pending] = useActionState<AuthActionResult | undefined, FormData>(
    registerAction,
    undefined
  );

  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="phone" className="mb-1 block text-xs text-slate-400">
          شماره موبایل
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          required
          dir="ltr"
          className={inputClass}
          placeholder="۰۹۱۲ ۳۴۵ ۶۷۸۹"
        />
        <p className="mt-1 text-[11px] text-slate-500">با این شماره وارد می‌شوید (مثال: 09123456789).</p>
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-xs text-slate-400">
          رمز عبور (حداقل ۸ کاراکتر)
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          dir="ltr"
          className={inputClass}
          placeholder="••••••••"
        />
      </div>
      <div>
        <label htmlFor="confirmPassword" className="mb-1 block text-xs text-slate-400">
          تکرار رمز عبور
        </label>
        <input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          dir="ltr"
          className={inputClass}
          placeholder="••••••••"
        />
      </div>

      {state?.error && <p className="text-xs text-rose-400">{state.error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
        ایجاد حساب
      </button>

      <p className="text-center text-xs text-slate-500">
        حساب دارید؟{" "}
        <Link href="/login" className="text-emerald-400 hover:underline">
          ورود
        </Link>
      </p>
    </form>
  );
}
