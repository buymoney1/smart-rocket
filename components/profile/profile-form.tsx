"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { updateProfileAction, type ProfileActionResult } from "@/lib/profile/actions";
import { PLAYING_HANDS, PLAYING_LEVELS, PLAYING_STYLES } from "@/lib/validation/schemas";

const HAND_FA: Record<string, string> = { RIGHT: "راست", LEFT: "چپ" };
const LEVEL_FA: Record<string, string> = {
  BEGINNER: "مبتدی",
  INTERMEDIATE: "متوسط",
  ADVANCED: "پیشرفته",
  PRO: "حرفه‌ای",
};
const STYLE_FA: Record<string, string> = {
  OFFENSIVE: "تهاجمی",
  DEFENSIVE: "دفاعی",
  ALLROUND: "همه‌فن‌حریف",
};

export interface ProfileInitial {
  fullName: string;
  username: string;
  country: string;
  playingHand: string;
  playingLevel: string;
  playingStyle: string;
  experienceYears: number | null;
  preferredFrequencyPerWeek: number | null;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-slate-400">
      <span>{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  "rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500/50";

export function ProfileForm({ initial }: { initial: ProfileInitial }) {
  const [state, formAction, pending] = useActionState<ProfileActionResult | undefined, FormData>(
    updateProfileAction,
    undefined
  );

  useEffect(() => {
    if (state?.success) toast.success("پروفایل با موفقیت ذخیره شد");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نام کامل">
          <input name="fullName" defaultValue={initial.fullName} className={inputClass} />
        </Field>
        <Field label="نام کاربری">
          <input name="username" defaultValue={initial.username} className={inputClass} />
        </Field>
        <Field label="کشور">
          <input name="country" defaultValue={initial.country} className={inputClass} />
        </Field>
        <Field label="دست غالب">
          <select name="playingHand" defaultValue={initial.playingHand} className={inputClass}>
            <option value="">—</option>
            {PLAYING_HANDS.map((h) => (
              <option key={h} value={h}>
                {HAND_FA[h]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="سطح بازی">
          <select name="playingLevel" defaultValue={initial.playingLevel} className={inputClass}>
            <option value="">—</option>
            {PLAYING_LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_FA[l]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="سبک بازی">
          <select name="playingStyle" defaultValue={initial.playingStyle} className={inputClass}>
            <option value="">—</option>
            {PLAYING_STYLES.map((s) => (
              <option key={s} value={s}>
                {STYLE_FA[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="سابقه (سال)">
          <input
            name="experienceYears"
            type="number"
            min={0}
            max={80}
            defaultValue={initial.experienceYears ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="تعداد تمرین در هفته">
          <input
            name="preferredFrequencyPerWeek"
            type="number"
            min={0}
            max={14}
            defaultValue={initial.preferredFrequencyPerWeek ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
        ذخیره پروفایل
      </button>
    </form>
  );
}
