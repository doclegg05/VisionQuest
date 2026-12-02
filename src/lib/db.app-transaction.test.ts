/**
 * The app client's `$transaction` callback form, checked without a database
 * (review findings DB2). The database behaviour itself (one connection, the
 * RLS context set once, rollback) is proved in db.transactions.db.test.ts,
 * which runs in CI against Postgres as vq_app.
 *
 * Every case here must fail before any connection is attempted: DATABASE_URL
 * points at a port nothing listens on, so a case that reached the network
 * would fail with a connection error, not the error it asserts.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it, mock } from "node:test";

/** Every warning the code under test logs, so a case can count them. */
const warnings: Array<{ message: string; context: Record<string, unknown> }> = [];
const quiet = () => undefined;
mock.module("./logger", {
  namedExports: {
    logger: {
      debug: quiet,
      info: quiet,
      error: quiet,
      warn: (message: string, context: Record<string, unknown> = {}) => {
        warnings.push({ message, context });
      },
    },
  },
});

const UNREACHABLE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
const FAKE_STUDENT = "stu-fake-db2";

let prisma: typeof import("./db").prisma;
let transactionOptionsWithDefaults: typeof import("./db").transactionOptionsWithDefaults;
let withRlsContext: typeof import("./rls-context").withRlsContext;
let runInAppTransactionScope: typeof import("./app-transaction-scope").runInAppTransactionScope;

const saved = {
  url: process.env.DATABASE_URL,
  admin: process.env.ADMIN_DATABASE_URL,
  injection: process.env.RLS_CONTEXT_INJECTION,
  strict: process.env.RLS_CONTEXT_STRICT,
  nodeEnv: process.env.NODE_ENV,
};

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

before(async () => {
  process.env.DATABASE_URL = UNREACHABLE_URL;
  delete process.env.ADMIN_DATABASE_URL;
  process.env.RLS_CONTEXT_INJECTION = "true";
  process.env.RLS_CONTEXT_STRICT = "true";
  Reflect.set(process.env, "NODE_ENV", "test");
  ({ prisma, transactionOptionsWithDefaults } = await import("./db"));
  ({ withRlsContext } = await import("./rls-context"));
  ({ runInAppTransactionScope } = await import("./app-transaction-scope"));
});

beforeEach(() => {
  warnings.length = 0;
});

after(async () => {
  await prisma.$disconnect();
  restore("DATABASE_URL", saved.url);
  restore("ADMIN_DATABASE_URL", saved.admin);
  restore("RLS_CONTEXT_INJECTION", saved.injection);
  restore("RLS_CONTEXT_STRICT", saved.strict);
  restore("NODE_ENV", saved.nodeEnv);
});

/**
 * A plain Error whose message matches. Prisma's own errors quote the calling
 * source lines, which here contain the pattern text, so a Prisma connection
 * error would otherwise match the regex and pass for the guard.
 */
const guardError = (pattern: RegExp) => (error: unknown): boolean =>
  error instanceof Error && Object.getPrototypeOf(error) === Error.prototype && pattern.test(error.message);

const asStudent = <T>(fn: () => Promise<T>): Promise<T> =>
  withRlsContext({ userId: FAKE_STUDENT, role: "student", studentId: FAKE_STUDENT }, fn);

describe("app client $transaction, strict mode, no database", () => {
  it("a callback transaction with no RLS context throws before it opens", async () => {
    let ran = false;
    await assert.rejects(
      () =>
        prisma.$transaction(async () => {
          ran = true;
        }),
      guardError(/no RLS context/),
    );
    assert.equal(ran, false, "the callback must not run without a context");
  });

  it("the global client used inside an open app transaction throws", async () => {
    await assert.rejects(
      () => asStudent(() => runInAppTransactionScope(async () => prisma.notification.count())),
      guardError(/inside an open app transaction/),
    );
  });

  it("a nested callback transaction on the global client throws", async () => {
    await assert.rejects(
      () => asStudent(() => runInAppTransactionScope(async () => prisma.$transaction(async () => 1))),
      guardError(/inside an open app transaction/),
    );
  });

  it("the scope closes with its transaction, so later work on the global client is not refused for it", async () => {
    // The late query starts inside the scope, so it inherits the scope's
    // store, and runs only after the scope has closed. It is awaited inside
    // the RLS context: a lazy Prisma promise awaited outside would run with no
    // context and fail for that reason, whatever the scope did.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await asStudent(async () => {
      let late: Promise<number> | undefined;
      await runInAppTransactionScope(async () => {
        late = (async () => {
          await gate;
          return prisma.notification.count();
        })();
        late.catch(() => undefined);
      });
      if (!late) throw new Error("the scope did not run");
      release();
      await assert.rejects(
        late,
        (error: unknown) =>
          error instanceof Error &&
          Object.getPrototypeOf(error) !== Error.prototype &&
          !/inside an open app transaction|no RLS context/.test(error.message),
        "a query after the transaction ended reached the database and was not refused as inside it",
      );
    });
  });

  it("refuses the array form at run time, so a variable or an alias cannot bring it back", async () => {
    const queries: never[] = [];
    await assert.rejects(
      () => asStudent(() => prisma.$transaction(queries)),
      guardError(/array form/),
    );
  });
});

describe("app client $transaction in production, no database", () => {
  it("warns once per call site when the global client runs inside an open app transaction, with no ids", async () => {
    Reflect.set(process.env, "NODE_ENV", "production");
    try {
      for (let i = 0; i < 3; i++) {
        await assert.rejects(
          () => asStudent(() => runInAppTransactionScope(async () => prisma.studentTask.count())),
          (error: unknown) => !guardError(/inside an open app transaction/)(error),
          "production must not refuse the query",
        );
      }
    } finally {
      Reflect.set(process.env, "NODE_ENV", "test");
    }
    const outOfBand = warnings.filter((entry) => /inside an open app transaction/.test(entry.message));
    assert.equal(outOfBand.length, 1, "one warning per call site, not one per query");
    assert.deepEqual(outOfBand[0].context, { model: "StudentTask", operation: "count" });
  });
});

describe("transaction options", () => {
  it("an explicit undefined keeps the default instead of Prisma's", () => {
    const options = transactionOptionsWithDefaults({ maxWait: undefined, timeout: undefined });
    assert.equal(options.maxWait, 10_000);
    assert.equal(options.timeout, 10_000);
    assert.equal("isolationLevel" in options, false);
  });

  it("a caller's own values win", () => {
    const options = transactionOptionsWithDefaults({ timeout: 30_000, isolationLevel: "Serializable" });
    assert.equal(options.timeout, 30_000);
    assert.equal(options.isolationLevel, "Serializable");
  });
});
