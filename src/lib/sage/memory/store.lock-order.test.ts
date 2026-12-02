/**
 * withSubjectLock holds its lock and does its writes on one transaction, and
 * the embedding network call happens before the lock is taken (review
 * findings DB2). Checked with a faked client that records the order of
 * events and which handle each statement ran on; the database proof of the
 * lock itself is case 3 in src/lib/db.transactions.db.test.ts.
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { MemoryCandidate } from "./schema";

const events: string[] = [];
let transactionOpen = false;

function onGlobal(name: string): void {
  events.push(transactionOpen ? `global-inside-transaction:${name}` : `global:${name}`);
}

const rawText = (strings: TemplateStringsArray): string => strings.join("?");

const tx = {
  $executeRaw: async (strings: TemplateStringsArray) => {
    events.push(rawText(strings).includes("pg_advisory_xact_lock") ? "tx:lock" : "tx:execute");
    return 1;
  },
  $queryRaw: async () => {
    events.push("tx:query");
    return [];
  },
  sageMemory: {
    findMany: async () => {
      events.push("tx:findMany");
      return [];
    },
    create: async () => {
      events.push("tx:create");
      return { id: "mem-fake" };
    },
  },
};

const fakePrisma = {
  $executeRaw: async () => {
    onGlobal("execute");
    return 1;
  },
  $queryRaw: async () => {
    onGlobal("query");
    return [];
  },
  sageMemory: {
    findMany: async () => {
      onGlobal("findMany");
      return [];
    },
    create: async () => {
      onGlobal("create");
      return { id: "mem-fake" };
    },
  },
  $transaction: async <T>(fn: (client: typeof tx) => Promise<T>): Promise<T> => {
    events.push("begin");
    transactionOpen = true;
    try {
      return await fn(tx);
    } finally {
      transactionOpen = false;
      events.push("end");
    }
  },
};

mock.module("@/lib/db", { namedExports: { prisma: fakePrisma } });
mock.module("@/lib/ai/identity", { namedExports: { loadIdentityInput: async () => ({}) } });
mock.module("@/lib/ai/embeddings", {
  namedExports: {
    embedTextsWithModel: async (texts: string[]) => {
      events.push(transactionOpen ? "embed-inside-transaction" : "embed");
      return { vectors: texts.map(() => [1, 0, 0, 0]), model: "fake-embedding-model" };
    },
    toVectorLiteral: (vector: number[]) => `[${vector.join(",")}]`,
  },
});
mock.module("@/lib/ai/embedding-provider", {
  namedExports: { getActiveEmbeddingModel: async () => "fake-embedding-model" },
});

let store: typeof import("./store");

before(async () => {
  delete process.env.COHORT_DEMO_LOCAL_ONLY;
  delete process.env.COHORT_DEMO_MODE;
  delete process.env.VQ_MAC_RELAY_ENABLED;
  store = await import("./store");
});

beforeEach(() => {
  events.length = 0;
  transactionOpen = false;
});

function candidate(content: string): MemoryCandidate {
  return {
    subjectType: "student",
    subjectId: "subject-fake",
    kind: "semantic",
    content,
    category: "preference",
    confidence: 0.9,
    sourceType: "conversation",
    sourceId: "conv-fake",
  };
}

describe("withSubjectLock", () => {
  it("takes the lock on the transaction and hands the same transaction to the work", async () => {
    let handed: unknown;
    await store.withSubjectLock("subject-fake", async (client) => {
      handed = client;
      events.push("work");
    });
    assert.equal(handed, tx, "the work must receive the lock-holding transaction");
    assert.deepEqual(events, ["begin", "tx:lock", "work", "end"]);
  });
});

describe("storeMemoryCandidates without a caller transaction", () => {
  it("embeds before the lock, then writes only on the lock-holding transaction", async () => {
    const result = await store.storeMemoryCandidates([candidate("Prefers morning classes.")], {
      usage: { studentId: "subject-fake", callSite: "test" },
      semanticDedupe: true,
    });
    assert.deepEqual(result, { stored: 1, deduped: 0 });
    assert.ok(!events.some((event) => event.startsWith("global-inside-transaction")), `escaped: ${events.join(", ")}`);
    assert.ok(!events.includes("embed-inside-transaction"), `embedded inside the lock: ${events.join(", ")}`);
    const embed = events.indexOf("embed");
    const lock = events.indexOf("tx:lock");
    assert.ok(embed >= 0 && lock > embed, `the embedding must come before the lock: ${events.join(", ")}`);
    assert.ok(events.indexOf("tx:create") > lock, `the insert must run on the transaction after the lock: ${events.join(", ")}`);
  });
});
