"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Radio,
  ListChecks,
  TrendingUp,
  Sparkles,
  GitCompareArrows,
  UserCog,
  ShieldCheck,
  LogOut,
  Activity,
  Compass,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/lib/auth/actions";

const NAV = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/monitor", label: "مانیتور زنده", icon: Radio },
  { href: "/racket-3d", label: "تحلیل سه‌بعدی", icon: Compass },
  { href: "/sessions", label: "جلسات تمرین", icon: ListChecks },
  { href: "/analysis", label: "تحلیل عملکرد", icon: Activity },
  { href: "/benchmark", label: "مقایسه با مرجع", icon: GitCompareArrows },
  { href: "/coach", label: "مربی هوشمند", icon: Sparkles },
  { href: "/progress", label: "پیشرفت", icon: TrendingUp },
  { href: "/profile", label: "پروفایل و دستگاه‌ها", icon: UserCog },
];

export function Sidebar({ user }: { user: { name: string; role: string } }) {
  const pathname = usePathname();

  return (
    <aside className="flex w-full shrink-0 flex-col gap-2 border-white/10 bg-slate-950/70 p-4 md:h-screen md:w-64 md:border-l">
      <Link href="/dashboard" className="mb-4 flex items-center gap-2 px-2">
        <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
          <Activity className="size-5" />
        </span>
        <div>
          <div className="text-sm font-bold text-slate-100">TTSwing</div>
          <div className="text-[10px] text-slate-500">Train Smarter</div>
        </div>
      </Link>

      <nav className="flex flex-row gap-1 overflow-x-auto md:flex-col md:overflow-visible">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
              )}
            >
              <item.icon className="size-4" />
              <span className="whitespace-nowrap">{item.label}</span>
            </Link>
          );
        })}

        {user.role === "ADMIN" && (
          <Link
            href="/admin"
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors",
              pathname === "/admin"
                ? "bg-amber-500/15 text-amber-300"
                : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
            )}
          >
            <ShieldCheck className="size-4" />
            <span className="whitespace-nowrap">مدیریت</span>
          </Link>
        )}
      </nav>

      <div className="mt-auto hidden flex-col gap-2 border-t border-white/10 pt-3 md:flex">
        <div className="px-2">
          <div className="truncate text-sm text-slate-200">{user.name}</div>
          <div className="text-[10px] text-slate-500">{user.role}</div>
        </div>
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-400 transition-colors hover:bg-rose-500/10"
          >
            <LogOut className="size-4" />
            خروج
          </button>
        </form>
      </div>
    </aside>
  );
}
