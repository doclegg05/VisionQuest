/**
 * `cached()` with a say over what is worth keeping.
 *
 * `cached()` (src/lib/cache.ts) stores whatever its fetcher resolves with, an
 * empty answer included. That is wrong for the dashboard's reads: in
 * production a query that lost its RLS context returns empty rows, and a
 * cached zero would then be served for the whole TTL ("Finish your
 * orientation" pinned on a student who finished it). It is also wrong for a
 * one-time gate, where only "satisfied" is safe to remember.
 *
 * How it works without changing `cached()`: `cached()` stores a value only
 * when its fetcher resolves. Here the fetcher throws a marker when `keep`
 * refuses the value, so `cached()` stores nothing, and the refused value goes
 * back to the caller from the closure. A real error passes through untouched
 * and is not stored either.
 */
import { cached } from "@/lib/cache";

/** Raised inside the fetcher so `cached()` does not store a refused value. Never leaves this module. */
class NotKept extends Error {
  constructor() {
    super("value not worth caching");
    this.name = "NotKept";
  }
}

/**
 * Reads through the process cache, storing the value only when `keep` accepts
 * it. A refused value is returned and read again on the next call.
 */
export async function cachedWhen<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  keep: (value: T) => boolean,
): Promise<T> {
  let refused: { value: T } | undefined;
  try {
    return await cached(key, ttlSeconds, async () => {
      const value = await fetcher();
      if (keep(value)) return value;
      refused = { value };
      throw new NotKept();
    });
  } catch (error) {
    if (!(error instanceof NotKept)) throw error;
    // `refused` is set when this call ran the fetcher. A call that joined
    // another call's read while it was in flight shares that read's marker
    // but not its value, so it reads for itself: a refused value is never
    // handed from one caller to another.
    return refused ? refused.value : fetcher();
  }
}
