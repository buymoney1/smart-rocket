"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, LogIn } from "lucide-react";
import { loginAction, type AuthActionResult } from "@/lib/auth/actions";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-slate-900/60 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-emerald-500/60";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<AuthActionResult | undefined, FormData>(
    loginAction,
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
          type="text"
          inputMode="numeric"
          autoComplete="username"
          required
          dir="ltr"
          className={inputClass}
          placeholder="۰۹۱۲ ۳۴۵ ۶۷۸۹"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-xs text-slate-400">
          رمز عبور
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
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
        {pending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
        ورود
      </button>

      <div className="flex items-center justify-between text-xs">
        <Link href="/forgot-password" className="text-slate-400 hover:text-emerald-400">
          رمز عبور را فراموش کردم
        </Link>
        <span className="text-slate-500">
          حساب ندارید؟{" "}
          <Link href="/register" className="text-emerald-400 hover:underline">
            ثبت‌نام
          </Link>
        </span>
      </div>
    </form>
  );
}
