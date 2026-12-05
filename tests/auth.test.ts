import { describe, it, expect, beforeAll } from "vitest";

// The session module validates env on first use; provide minimal values so the
// pure token functions can run without a real database.
beforeAll(() => {
  process.env.AUTH_SECRET ||= "test-secret-key-0123456789";
  process.env.DATABASE_URL ||= "mongodb://localhost/test";
});

describe("session token", () => {
  it("round-trips a user through sign + verify", async () => {
    const { createSessionToken, verifySessionToken } = await import("@/lib/auth/session");
    const token = await createSessionToken({ id: "user-123", email: "a@b.c", role: "USER" });
    const decoded = await verifySessionToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded!.id).toBe("user-123");
    expect(decoded!.email).toBe("a@b.c");
    expect(decoded!.role).toBe("USER");
  });

  it("rejects a tampered token", async () => {
    const { createSessionToken, verifySessionToken } = await import("@/lib/auth/session");
    const token = await createSessionToken({ id: "u1", email: "x@y.z", role: "ADMIN" });
    const tampered = token.slice(0, -3) + "abc";
    const decoded = await verifySessionToken(tampered);
    expect(decoded).toBeNull();
  });

  it("rejects malformed input", async () => {
    const { verifySessionToken } = await import("@/lib/auth/session");
    expect(await verifySessionToken("not-a-jwt")).toBeNull();
    expect(await verifySessionToken("")).toBeNull();
  });
});
