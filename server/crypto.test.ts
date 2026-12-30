import { describe, expect, it } from "vitest";
import { generateAuthToken, hashPassword, hashToken, verifyPassword } from "./crypto";

describe("hashPassword / verifyPassword", () => {
  it("accepts the right password and rejects others", async () => {
    const stored = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(await verifyPassword("correct horsE", stored)).toBe(false);
  });

  it("salts each hash, so the same password never gives the same result", async () => {
    const [a, b] = await Promise.all([hashPassword("same password"), hashPassword("same password")]);
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$")).toBe(true);
  });

  it("rejects anything that isn't one of its hashes", async () => {
    // e.g. an account saved before scrypt, which stored plain SHA-256
    expect(await verifyPassword("password", "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8")).toBe(false);
  });
});

describe("tokens", () => {
  it("are random and stored as a fixed hash", () => {
    const token = generateAuthToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(generateAuthToken()).not.toBe(token);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(token);
  });
});
