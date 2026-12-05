import Link from "next/link";
import {
  Activity,
  Bluetooth,
  ChartLine,
  Sparkles,
  Target,
  ShieldCheck,
  ArrowLeft,
  Dumbbell,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/dal";

const FEATURES = [
  {
    icon: Bluetooth,
    title: "اتصال مستقیم راکت",
    desc: "اتصال بلوتوث راکت سنسوردار و دریافت داده زنده شتاب‌سنج و ژیروسکوپ.",
  },
  {
    icon: ChartLine,
    title: "تحلیل حرکتی دقیق",
    desc: "شناسایی خودکار ضربه، استخراج ویژگی‌های حرکتی و محاسبه شاخص‌های عملکردی.",
  },
  {
    icon: Target,
    title: "مقایسه با داده مرجع",
    desc: "مقایسه آماری عملکرد شما با دیتاست معتبر TTSWING با ذکر صریح محدودیت‌ها.",
  },
  {
    icon: Sparkles,
    title: "مربی هوشمند",
    desc: "شناسایی نقاط قوت و ضعف و ارائه تمرین‌های اصلاحی قابل اندازه‌گیری.",
  },
  {
    icon: Activity,
    title: "پیگیری پیشرفت",
    desc: "تاریخچه کامل جلسات، رکوردهای شخصی و روند پیشرفت در طول زمان.",
  },
  {
    icon: ShieldCheck,
    title: "امنیت چندکاربره",
    desc: "حساب مستقل، نشست امن و جداسازی کامل داده‌ی هر کاربر از دیگران.",
  },
];

export default async function LandingPage() {
  const user = await getCurrentUser();

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
            <Activity className="size-5" />
          </span>
          <div>
            <div className="text-lg font-bold">TTSwing</div>
            <div className="text-[10px] text-slate-500">Table Tennis Intelligence</div>
          </div>
        </div>
        <nav className="flex items-center gap-2">
          {user ? (
            <Link
              href="/dashboard"
              className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400"
            >
              ورود به داشبورد
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-xl px-4 py-2 text-sm text-slate-300 hover:bg-white/5">
                ورود
              </Link>
              <Link
                href="/register"
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400"
              >
                ثبت‌نام
              </Link>
            </>
          )}
        </nav>
      </header>

      <section className="mt-16 grid items-center gap-10 md:grid-cols-2">
        <div className="space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
            <Dumbbell className="size-3.5" />
            مربی شخصی داده‌محور تنیس روی میز
          </span>
          <h1 className="text-4xl font-extrabold leading-tight text-slate-50 md:text-5xl">
            هوشمندتر تمرین کن،
            <br />
            عمیق‌تر تحلیل کن،
            <br />
            <span className="text-emerald-400">بهتر بازی کن.</span>
          </h1>
          <p className="max-w-lg text-sm leading-7 text-slate-400">
            TTSwing یک اکوسیستم هوشمند برای شناخت، تحلیل و بهبود عملکرد بازیکنان تنیس روی میز است.
            هر ضربه قابل تحلیل است، هر تحلیل به یک شاخص واقعی متصل است و هر پیشنهاد با هدف بهبود
            عملکرد ارائه می‌شود.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={user ? "/monitor" : "/register"}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              شروع تمرین هوشمند
              <ArrowLeft className="size-4" />
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-white/10 px-5 py-3 text-sm text-slate-300 hover:bg-white/5"
            >
              حساب دارم
            </Link>
          </div>
        </div>

        <div className="relative">
          <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900 to-slate-950 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
              <span>وضعیت زنده راکت</span>
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="live-dot size-2 rounded-full bg-emerald-400" /> متصل
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { k: "شتاب کل", v: "3.42 g" },
                { k: "سرعت زاویه‌ای", v: "182 dps" },
                { k: "نرخ نمونه", v: "200 Hz" },
                { k: "ضربات شناسایی‌شده", v: "۱۲" },
              ].map((x) => (
                <div key={x.k} className="rounded-xl border border-white/5 bg-slate-800/40 p-3">
                  <div className="text-[10px] text-slate-500">{x.k}</div>
                  <div className="numeric mt-1 text-lg font-bold text-slate-100">{x.v}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 h-24 overflow-hidden rounded-xl bg-slate-900/70 p-2">
              <svg viewBox="0 0 300 80" className="size-full">
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2"
                  points="0,60 20,58 40,62 60,30 80,52 100,20 120,50 140,28 160,55 180,18 200,48 220,30 240,54 260,25 280,50 300,40"
                />
              </svg>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-2xl border border-white/10 bg-slate-900/40 p-5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
              <f.icon className="size-5" />
            </span>
            <h3 className="mt-4 text-sm font-semibold text-slate-200">{f.title}</h3>
            <p className="mt-1 text-xs leading-6 text-slate-500">{f.desc}</p>
          </div>
        ))}
      </section>

      <footer className="mt-20 border-t border-white/10 pt-6 text-center text-xs text-slate-600">
        TTSwing — Train Smarter. Analyze Deeper. Play Better.
      </footer>
    </main>
  );
}
