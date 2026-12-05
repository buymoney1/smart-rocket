import bcrypt from "bcryptjs";

const SALT_ROUNDS = 10;

/** Hash a plaintext password. Never store the raw value. */
export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, SALT_ROUNDS);
}

/** Verify a plaintext password against a stored hash (constant-time compare). */
export function verifyPassword(plain: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(plain, hash);
  } catch {
    return false;
  }
}
