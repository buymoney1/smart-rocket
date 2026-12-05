import { redirect } from "next/navigation";
import Link from "next/link";
import { Activity } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/dal";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export default async function ForgotPasswordPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Activity className="size-5" />
            </span>
            <span className="text-lg font-bold">TTSwing</span>
          </Link>
          <p className="text-xs text-slate-500">بازیابی رمز عبور</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6">
          <ForgotPasswordForm />
        </div>
      </div>
    </main>
  );
}
