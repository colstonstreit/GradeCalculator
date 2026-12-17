import { describe, expect, it } from "vitest";
import { RateLimiter } from "./rateLimit";

/** A limiter of 3 per minute, with a clock the test moves by hand. */
function setUp() {
  let time = 0;
  const limiter = new RateLimiter(3, 60_000, () => time);
  return { limiter, advance: (ms: number) => (time += ms) };
}

describe("RateLimiter", () => {
  it("blocks a key once it reaches the limit", () => {
    const { limiter } = setUp();
    limiter.record("a");
    limiter.record("a");
    expect(limiter.blockedFor("a")).toBe(0);
    limiter.record("a");
    expect(limiter.blockedFor("a")).toBe(60_000);
  });

  it("counts keys separately", () => {
    const { limiter } = setUp();
    for (let i = 0; i < 3; i++) limiter.record("a");
    expect(limiter.blockedFor("b")).toBe(0);
  });

  it("lets the key try again once its window has passed", () => {
    const { limiter, advance } = setUp();
    for (let i = 0; i < 3; i++) limiter.record("a");
    advance(45_000);
    expect(limiter.blockedFor("a")).toBe(15_000);
    advance(15_000);
    expect(limiter.blockedFor("a")).toBe(0);
    limiter.record("a");
    expect(limiter.blockedFor("a")).toBe(0);
  });

  it("forgets a key when cleared", () => {
    const { limiter } = setUp();
    for (let i = 0; i < 3; i++) limiter.record("a");
    limiter.clear("a");
    expect(limiter.blockedFor("a")).toBe(0);
  });
});
