import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth/session";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: string;
  phoneNumber: string | null;
  phoneVerified: boolean;
}

/**
 * Data Access Layer: the single source of truth for "who is the current user".
 * Reads the signed session cookie and re-validates against the database, so a
 * deleted/renamed user cannot continue with a stale token. Returns null when
 * unauthenticated.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      phoneNumber: true,
      phoneVerified: true,
    },
  });
  if (!user) return null;
  return user;
}

/** Require an authenticated user or redirect to the login page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Require an administrator or deny access. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/dashboard");
  return user;
}
