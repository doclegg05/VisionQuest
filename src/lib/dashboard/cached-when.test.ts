import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { invalidatePrefix } from "@/lib/cache";
import { cachedWhen } from "./cached-when";

// `cached()` stores whatever its fetcher resolves with, an empty answer
// included. In production a query that lost its RLS context returns empty
// rows, so a cached zero would be served to the student for the whole TTL.
// `cachedWhen` is `cached()` with a say over what is worth keeping.

const PREFIX = "cached-when-test:";
const TTL = 60;
const isPositive = (value: number) => value > 0;

beforeEach(() => { invalidatePrefix(PREFIX); });

describe("cachedWhen", () => {
  it("stores a value worth keeping: the second call does not fetch", async () => {
    let fetches = 0;
    const read = () => cachedWhen(`${PREFIX}kept`, TTL, async () => { fetches += 1; return 8; }, isPositive);

    assert.equal(await read(), 8);
    assert.equal(await read(), 8);
    assert.equal(fetches, 1);
  });

  it("returns a refused value to its caller and never stores it", async () => {
    let fetches = 0;
    const read = () => cachedWhen(`${PREFIX}refused`, TTL, async () => { fetches += 1; return 0; }, isPositive);

    assert.equal(await read(), 0);
    assert.equal(await read(), 0);
    assert.equal(await read(), 0);
    assert.equal(fetches, 3, "an empty answer must be read again every time");
  });

  it("starts keeping the value as soon as it is worth keeping", async () => {
    const answers = [0, 0, 5, 9];
    let fetches = 0;
    const read = () => cachedWhen(`${PREFIX}later`, TTL, async () => answers[fetches++], isPositive);

    assert.deepEqual([await read(), await read(), await read(), await read()], [0, 0, 5, 5]);
    assert.equal(fetches, 3);
  });

  it("lets an error through and stores nothing", async () => {
    let fetches = 0;
    const read = () => cachedWhen(`${PREFIX}error`, TTL, async () => {
      fetches += 1;
      if (fetches === 1) throw new Error("database offline");
      return 4;
    }, isPositive);

    await assert.rejects(read(), /database offline/);
    assert.equal(await read(), 4);
    assert.equal(fetches, 2);
  });

  it("gives every caller of a refused value an answer when they ask at once", async () => {
    let fetches = 0;
    const read = () => cachedWhen(`${PREFIX}together`, TTL, async () => { fetches += 1; return 0; }, isPositive);

    assert.deepEqual(await Promise.all([read(), read(), read()]), [0, 0, 0]);
    assert.equal(await read(), 0);
    assert.ok(fetches >= 2, "nothing was stored, so the later call read again");
  });

  it("shares one fetch between callers that ask at once for a value worth keeping", async () => {
    let fetches = 0;
    const read = () => cachedWhen(`${PREFIX}shared`, TTL, async () => { fetches += 1; return 3; }, isPositive);

    assert.deepEqual(await Promise.all([read(), read(), read()]), [3, 3, 3]);
    assert.equal(fetches, 1);
  });
});
