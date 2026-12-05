export const MODE_LABELS_FA: Record<string, string> = {
  swing_in_air: "سوئینگ در هوا",
  full_power_stroke: "ضربه تمام‌قدرت",
  stable_hitting: "ضربه پایدار",
  unknown: "نامشخص",
};

export const SESSION_STATUS_FA: Record<string, string> = {
  CREATED: "ایجادشده",
  CONNECTING: "در حال اتصال",
  CALIBRATING: "کالیبراسیون",
  RECORDING: "در حال ثبت",
  PAUSED: "متوقف",
  PROCESSING: "در حال پردازش",
  COMPLETED: "تکمیل‌شده",
  FAILED: "ناموفق",
};

export const INSIGHT_KIND_FA: Record<string, { label: string; tone: "emerald" | "rose" | "amber" }> = {
  STRENGTH: { label: "نقطه قوت", tone: "emerald" },
  WEAKNESS: { label: "نقطه ضعف", tone: "rose" },
  RECOMMENDATION: { label: "پیشنهاد", tone: "amber" },
};
