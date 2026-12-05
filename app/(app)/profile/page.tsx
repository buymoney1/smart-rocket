import { UserCog, Mail, ShieldCheck, Bluetooth, LogOut, KeyRound } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { listDevices } from "@/lib/sessions/service";
import { logoutAction } from "@/lib/auth/actions";
import { Card, CardTitle, Badge } from "@/components/ui/primitives";
import { ProfileForm, type ProfileInitial } from "@/components/profile/profile-form";
import { DeviceManager, type DeviceRow } from "@/components/devices/device-manager";
import { formatDate } from "@/lib/utils";

export default async function ProfilePage() {
  const user = await requireUser();

  const [profile, devices] = await Promise.all([
    prisma.playerProfile.findUnique({ where: { userId: user.id } }),
    listDevices(user.id),
  ]);

  const initial: ProfileInitial = {
    fullName: profile?.fullName ?? user.name,
    username: profile?.username ?? "",
    country: profile?.country ?? "",
    playingHand: profile?.playingHand ?? "",
    playingLevel: profile?.playingLevel ?? "",
    playingStyle: profile?.playingStyle ?? "",
    experienceYears: profile?.experienceYears ?? null,
    preferredFrequencyPerWeek: profile?.preferredFrequencyPerWeek ?? null,
  };

  const deviceRows: DeviceRow[] = devices.map((d) => ({
    id: d.id,
    deviceId: d.deviceId,
    name: d.name,
    model: d.model,
    status: d.status,
    sensorModel: d.sensorModel,
    samplingRateHz: d.samplingRateHz,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">پروفایل و دستگاه‌ها</h1>
        <p className="mt-1 text-sm text-slate-400">اطلاعات بازیکن و راکت‌های متصل خود را مدیریت کنید</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-3">
          <Mail className="size-5 text-emerald-400" />
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500">موبایل</div>
            <div className="truncate text-sm text-slate-200" dir="ltr">
              {user.phoneNumber ?? user.email}
            </div>
            {user.phoneNumber && (
              <div className="mt-1">
                <Badge tone={user.phoneVerified ? "emerald" : "amber"}>
                  {user.phoneVerified ? "تأیید‌شده" : "تأیید نشده"}
                </Badge>
              </div>
            )}
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <ShieldCheck className="size-5 text-emerald-400" />
          <div>
            <div className="text-[11px] text-slate-500">نقش حساب</div>
            <Badge tone={user.role === "ADMIN" ? "amber" : "sky"}>{user.role === "ADMIN" ? "مدیر" : "کاربر"}</Badge>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <Bluetooth className="size-5 text-emerald-400" />
          <div>
            <div className="text-[11px] text-slate-500">دستگاه‌های متصل</div>
            <div className="numeric text-sm text-slate-200">{devices.length}</div>
          </div>
        </Card>
      </div>

      <Card>
        <CardTitle icon={UserCog}>اطلاعات بازیکن</CardTitle>
        <ProfileForm initial={initial} />
      </Card>

      <Card>
        <CardTitle icon={Bluetooth}>دستگاه‌های راکت</CardTitle>
        <DeviceManager initial={deviceRows} />
      </Card>

      <Card>
        <CardTitle icon={KeyRound}>مدیریت حساب</CardTitle>
        <div className="space-y-3 text-sm text-slate-400">
          <p className="text-xs text-slate-500">
            تاریخ عضویت: {formatDate(profile?.createdAt ?? null)}
          </p>
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 px-4 py-2 text-sm text-rose-400 transition-colors hover:bg-rose-500/10"
            >
              <LogOut className="size-4" />
              خروج از حساب
            </button>
          </form>
        </div>
      </Card>
    </div>
  );
}
