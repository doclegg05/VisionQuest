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
import { after, before, describe, it } from "node:test";

const UNREACHABLE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
const FAKE_STUDENT = "stu-fake-db2";

let prisma: typeof import("./db").prisma;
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
  ({ prisma } = await import("./db"));
  ({ withRlsContext } = await import("./rls-context"));
  ({ runInAppTransactionScope } = await import("./app-transaction-scope"));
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
    let escaped: (() => Promise<number>) | undefined;
    await asStudent(() =>
      runInAppTransactionScope(async () => {
        escaped = () => prisma.notification.count();
      }),
    );
    if (!escaped) throw new Error("the scope did not run");
    const late = escaped;
    await assert.rejects(
      () => asStudent(late),
      (error: unknown) => !guardError(/inside an open app transaction/)(error),
      "a query after the transaction ended must not be refused as inside it",
    );
  });
});
