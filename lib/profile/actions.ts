"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/dal";
import { profileSchema } from "@/lib/validation/schemas";

export interface ProfileActionResult {
  error?: string;
  success?: boolean;
}

/**
 * Update the current user's player profile. The target user id is always taken
 * from the authenticated session (never from the form) so a user can only ever
 * edit their own profile.
 */
export async function updateProfileAction(
  _prev: ProfileActionResult | undefined,
  formData: FormData
): Promise<ProfileActionResult> {
  const user = await requireUser();

  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName") ?? "",
    username: formData.get("username") ?? "",
    country: formData.get("country") ?? "",
    playingHand: formData.get("playingHand") ?? "",
    playingLevel: formData.get("playingLevel") ?? "",
    playingStyle: formData.get("playingStyle") ?? "",
    experienceYears: formData.get("experienceYears") || undefined,
    preferredFrequencyPerWeek: formData.get("preferredFrequencyPerWeek") || undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "اطلاعات نامعتبر است" };
  }

  const d = parsed.data;
  // Normalise empty strings to null for optional fields.
  const norm = (v: string | undefined) => (v && v.length > 0 ? v : null);

  await prisma.playerProfile.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      fullName: norm(d.fullName),
      username: norm(d.username),
      country: norm(d.country),
      playingHand: norm(d.playingHand),
      playingLevel: norm(d.playingLevel),
      playingStyle: norm(d.playingStyle),
      experienceYears: d.experienceYears ?? null,
      preferredFrequencyPerWeek: d.preferredFrequencyPerWeek ?? null,
    },
    update: {
      fullName: norm(d.fullName),
      username: norm(d.username),
      country: norm(d.country),
      playingHand: norm(d.playingHand),
      playingLevel: norm(d.playingLevel),
      playingStyle: norm(d.playingStyle),
      experienceYears: d.experienceYears ?? null,
      preferredFrequencyPerWeek: d.preferredFrequencyPerWeek ?? null,
    },
  });

  return { success: true };
}
