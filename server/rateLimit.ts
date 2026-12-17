/**
 * Counts attempts per key (e.g. an IP address or a username) and blocks a key once it reaches the limit,
 * until its window has passed. Used to slow down password guessing and mass sign-ups.
 *
 * Counts are kept in memory: they reset when the server restarts, and if several copies of the server
 * ran behind a load balancer, each would count separately. That's fine for this app's single server;
 * a shared store such as Redis would be needed beyond that.
 */
export class RateLimiter {
  private readonly entries = new Map<string, { count: number; resetAt: number }>();

  /**
   * @param max Attempts allowed per window.
   * @param windowMs How long a key's count lasts, from its first attempt.
   * @param now The clock, replaceable in tests.
   */
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now
  ) {
    // Forget finished windows now and then, so the map doesn't grow forever.
    // unref() means this timer alone won't keep the process running.
    setInterval(() => this.sweep(), windowMs).unref();
  }

  /** How long until `key` may try again, in milliseconds; 0 if it isn't blocked. */
  blockedFor(key: string): number {
    const entry = this.current(key);
    return entry && entry.count >= this.max ? entry.resetAt - this.now() : 0;
  }

  record(key: string): void {
    const entry = this.current(key) ?? { count: 0, resetAt: this.now() + this.windowMs };
    entry.count++;
    this.entries.set(key, entry);
  }

  clear(key: string): void {
    this.entries.delete(key);
  }

  /** The key's entry, unless its window has passed. */
  private current(key: string) {
    const entry = this.entries.get(key);
    if (entry && entry.resetAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private sweep() {
    for (const key of this.entries.keys()) this.current(key);
  }
}
