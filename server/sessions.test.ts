import { describe, expect, it } from "vitest";
import { IDLE_MS, MAX_MS, nextExpiry, shouldRenew } from "./sessions";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("nextExpiry", () => {
  it("is an hour after the latest use", () => {
    expect(nextExpiry(5 * HOUR, 0)).toBe(6 * HOUR);
  });

  it("never goes past 30 days after logging in", () => {
    expect(nextExpiry(30 * DAY - 10 * 60 * 1000, 0)).toBe(MAX_MS);
  });
});

describe("shouldRenew", () => {
  it("waits until less than half the idle time is left", () => {
    const expiresAt = IDLE_MS;
    expect(shouldRenew(10 * 60 * 1000, 0, expiresAt)).toBe(false); // 50 minutes left
    expect(shouldRenew(40 * 60 * 1000, 0, expiresAt)).toBe(true); // 20 minutes left
  });

  it("stops renewing once the 30-day limit is reached", () => {
    const createdAt = 0;
    expect(shouldRenew(MAX_MS - 10 * 60 * 1000, createdAt, MAX_MS)).toBe(false);
  });

  it("keeps a session used every 20 minutes alive until the limit", () => {
    let expiresAt = nextExpiry(0, 0);
    for (let now = 0; now < expiresAt; now += 20 * 60 * 1000) {
      if (shouldRenew(now, 0, expiresAt)) expiresAt = nextExpiry(now, 0);
    }
    expect(expiresAt).toBe(MAX_MS);
  });
});
