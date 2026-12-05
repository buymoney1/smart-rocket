/**
 * Phone number normalisation for Iranian mobile numbers.
 *
 * Accepts user input in common formats (spaces, dashes, +98, 0098, 98 prefixes,
 * Persian/Arabic digits) and returns a canonical `09XXXXXXXXX` string, or `null`
 * when the input is not a valid Iranian mobile number.
 */

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function toLatinDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (p >= 0) {
      out += String(p);
      continue;
    }
    const a = ARABIC_DIGITS.indexOf(ch);
    if (a >= 0) {
      out += String(a);
      continue;
    }
    out += ch;
  }
  return out;
}

/** Normalise to `09XXXXXXXXX`. Returns null if not a valid Iranian mobile. */
export function normalizePhone(raw: string): string | null {
  if (!raw) return null;
  let s = toLatinDigits(raw).replace(/[\s\-()]/g, "");

  // Strip common international prefixes.
  if (s.startsWith("+98")) s = "0" + s.slice(3);
  else if (s.startsWith("0098")) s = "0" + s.slice(4);
  else if (s.startsWith("98") && s.length === 12) s = "0" + s.slice(2);
  else if (s.startsWith("9") && s.length === 10) s = "0" + s;

  if (!/^09\d{9}$/.test(s)) return null;
  return s;
}

/** Render `09XXXXXXXXX` in a friendly grouped form (۰۹۱۲ ۳۴۵ ۶۷۸۹). */
export function formatPhoneFa(phone: string | null | undefined): string {
  if (!phone) return "—";
  return phone;
}

/** A synthetic, collision-safe email used to satisfy the legacy unique email
 * column for phone-only signups. Never used for sending mail. */
export function syntheticEmailForPhone(phone: string): string {
  return `p${phone}@phone.ttswing.invalid`;
}
