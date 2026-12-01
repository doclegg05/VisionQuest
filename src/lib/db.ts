import { Prisma, PrismaClient } from "@prisma/client";
import { getRlsContext, type RlsContext } from "./rls-context";
import { rlsContextFromHeaders } from "./rls-headers";
import {
  applyChatContextWriteThrough,
  isChatContextWrite,
  type CertificationOwners,
  type ClassMembers,
  type WriteThroughLookups,
} from "./chat-context-write-through";
import { logger } from "./logger";
import { isInsideAppTransaction, runInAppTransactionScope } from "./app-transaction-scope";

/**
 * Connection pool configuration.
 *
 * Prisma uses a connection pool internally. These env vars control the pool
 * size and timeout, which is important for Render/Supabase free tier limits.
 *
 * Set via environment:
 *   DB_POOL_SIZE=5       (default, Supabase free tier max: 50)
 *   DB_POOL_TIMEOUT=10   (seconds to wait for a pool slot)
 *
 * For multi-instance deployments, reduce pool size per instance:
 *   2 instances × 5 pool = 10 connections (well under Supabase 50 limit)
 *
 * --- RLS STATUS (Slice C LIVE in prod; verified 2026-05-29) ---
 * RLS is ENABLED on ALL tables and ENFORCED in production:
 *   - Migration 20260403060000: RLS + vq_app policies on 29 student-data tables
 *   - Migration 20260415000000: RLS enabled on remaining 32 tables
 *   - Migration 20260421020000: vq_app role + managed_student_ids function
 *   - Migration 20260423120000/130000/140000: policy recovery + recursion fix
 *
 * In production `DATABASE_URL` points at the restricted `vq_app` role and
 * `RLS_CONTEXT_INJECTION=true` (both set in the Render dashboard, so they
 * are NOT visible in render.yaml). Verified 2026-05-29: as `vq_app` with no
 * session context, `SELECT count(*) FROM "Student"` returns 0 — policies
 * fail closed. Tenant isolation is enforced by the DB, not just app-layer
 * `where` clauses.
 *
 * When RLS_CONTEXT_INJECTION=true, every query wraps in a transaction that
 * calls `set_config('app.current_user_id', ..., true)` and friends so the
 * policies can see who is asking. A query with no context returns zero rows
 * (fail-closed) — a silent "empty page" in prod usually means a code path
 * touched `prisma` outside `withAuth` / server-component header context.
 *
 * `prismaAdmin` uses ADMIN_DATABASE_URL (the `postgres` role) and bypasses
 * RLS. Use it ONLY from internal cron endpoints, background job handlers,
 * pre-auth/public routes, and admin operations that must see all rows.
 */
/**
 * Give a connection URL a bounded pool, unless it already names one.
 *
 * Exported for its test: this is string surgery on a value nothing in the
 * process re-reads, so getting it wrong is invisible until the pool behaves
 * oddly under load. An explicit `connection_limit` or `pool_timeout` already
 * in the URL is left completely alone — an operator who set one meant it, and
 * silently adding the other half would be a second, different opinion.
 */
export function withPoolDefaults(url: string, poolSize: number, poolTimeout: number): string {
  if (!url) return url;
  if (url.includes("connection_limit=") || url.includes("pool_timeout=")) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}connection_limit=${poolSize}&pool_timeout=${poolTimeout}`;
}

/**
 * ADMIN_DATABASE_URL had no pool bound at all, which Prisma reads as "as many
 * connections as you like". That was survivable while prismaAdmin only did
 * short reads; the nudge runner changed it, because its run lock holds ONE
 * admin connection open for the length of a sweep. An unbounded admin pool
 * next to a long-lived checkout is how a Supabase instance runs out of
 * connections and every other request starts failing — including the app pool
 * students are waiting on.
 *
 * Ten rather than five: this pool serves crons and job handlers that fan out
 * (`mapWithConcurrency`), and one of its connections may be parked on the run
 * lock, so a five-connection ceiling would have the sweep contending with
 * itself.
 */
const ADMIN_POOL_SIZE = 10;
const ADMIN_POOL_TIMEOUT = 10;

/**
 * A positive integer from the environment, or the default.
 *
 * `parseInt` returns NaN for a typo and 0 for "0", and both go straight into
 * the URL: `connection_limit=NaN` is a connection string Prisma will not
 * parse, and `connection_limit=0` is a pool that can never serve a query.
 * A bad value should mean "use the default", not "break the database".
 */
function positiveIntFromEnv(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Whether the two clients point at the same database BEFORE pool params are
 * appended.
 *
 * Captured here because `applyPoolDefaults` rewrites both URLs with DIFFERENT
 * pool sizes (5 vs 10), so afterwards two identical URLs no longer compare
 * equal — and `buildAdminClient` decides whether to open a second connection
 * pool on exactly that comparison. Without this, an environment that sets
 * ADMIN_DATABASE_URL to the same value as DATABASE_URL (every environment
 * before Slice C) would quietly start running two pools against one database.
 */
const adminUrlMatchesAppUrl =
  Boolean(process.env.ADMIN_DATABASE_URL) &&
  process.env.ADMIN_DATABASE_URL === process.env.DATABASE_URL;

/** Seconds the app pool waits for a free connection (`pool_timeout`). */
const APP_POOL_TIMEOUT_SECONDS = positiveIntFromEnv(process.env.DB_POOL_TIMEOUT, 10);

function applyPoolDefaults(): void {
  const poolSize = positiveIntFromEnv(process.env.DB_POOL_SIZE, 5);
  const poolTimeout = APP_POOL_TIMEOUT_SECONDS;

  const url = process.env.DATABASE_URL ?? "";
  if (url) process.env.DATABASE_URL = withPoolDefaults(url, poolSize, poolTimeout);

  const adminUrl = process.env.ADMIN_DATABASE_URL ?? "";
  if (adminUrl) {
    process.env.ADMIN_DATABASE_URL = withPoolDefaults(
      adminUrl,
      positiveIntFromEnv(process.env.ADMIN_DB_POOL_SIZE, ADMIN_POOL_SIZE),
      positiveIntFromEnv(process.env.ADMIN_DB_POOL_TIMEOUT, ADMIN_POOL_TIMEOUT),
    );
  }
}

applyPoolDefaults();

/**
 * Prisma extension that injects the RLS session context into every query.
 *
 * Implementation note: Prisma's extension `query` callback cannot inject
 * into the caller's transaction, but `$transaction([...])` batch mode runs
 * its elements in a single implicit transaction over one connection. We
 * rely on that to issue three `set_config(..., is_local=true)` calls
 * followed by the actual query, all within the same transaction scope.
 *
 * When no RLS context is present (e.g. during startup, migrations, or
 * unauthenticated requests), the query runs unwrapped — currently a no-op
 * because we connect as `postgres`. Once Slice C swaps to `vq_app`, the
 * absence of context will fail-closed (no rows visible) which is the
 * correct default for unauthenticated access paths.
 */
async function tryLoadContextFromHeaders(): Promise<RlsContext | null> {
  // `next/headers` throws when called outside a request scope (scripts,
  // migrations, tests). Treat any failure as "no context" and let the
  // caller fall through to an unwrapped query.
  try {
    const { headers } = await import("next/headers");
    const store = await headers();
    return rlsContextFromHeaders(store);
  } catch {
    return null;
  }
}

/**
 * Signal when a Prisma query runs with no RLS context. Under `vq_app`
 * this path returns silently filtered results (rows that don't match
 * the ever-empty GUC predicates) — the same class of bug as the Library
 * 404s we chased on 2026-04-24.
 *
 * Three modes, chosen in order:
 *   - Production: silent. Legitimate anonymous paths would otherwise
 *     spam logs.
 *   - `RLS_CONTEXT_STRICT=true`: throw an Error. Intended for CI and
 *     any environment that wants hard enforcement. A caught exception
 *     is infinitely louder than a swallowed empty-result set.
 *   - Otherwise: `logger.warn`. Dev default; the noise is the feature.
 *
 * `DISABLE_RLS_CONTEXT_WARN=true` silences warn mode for scripts and
 * one-off migrations that legitimately bypass ALS.
 */
function warnMissingRlsContext(model: string | undefined, operation: string): void {
  if (process.env.NODE_ENV === "production") return;
  const modelLabel = model ?? "(unknown)";
  const hint =
    "API routes should use withAuth/withTeacherAuth (not withErrorHandler + getSession). Server components need the proxy to attach session headers (/api/* and /app routes).";
  if (process.env.RLS_CONTEXT_STRICT === "true") {
    throw new Error(
      `prisma.${modelLabel}.${operation} ran with no RLS context. ${hint}`,
    );
  }
  if (process.env.DISABLE_RLS_CONTEXT_WARN === "true") return;
  logger.warn("prisma query ran with no RLS context", {
    model: modelLabel,
    operation,
    hint,
  });
}

/** How often one call site may log the out-of-band warning below. */
const OUT_OF_BAND_WARN_INTERVAL_MS = 10 * 60 * 1000;
/** When each call site (model and operation) last logged it. */
const outOfBandWarnedAt = new Map<string, number>();

/**
 * Log one warning per call site per interval: the model and the operation,
 * never an id or an argument.
 */
function warnOncePerCallSite(message: string, model: string, operation: string): void {
  const site = `${model}.${operation}`;
  const now = Date.now();
  const last = outOfBandWarnedAt.get(site);
  if (last !== undefined && now - last < OUT_OF_BAND_WARN_INTERVAL_MS) return;
  outOfBandWarnedAt.set(site, now);
  logger.warn(message, { model, operation });
}

/**
 * The global `prisma` was used while an app transaction was open on this
 * async path. That query runs on a second pooled connection, outside the
 * transaction, and does not roll back with it. Strict mode throws. Elsewhere,
 * production included, it runs as it always has and warns once per call site.
 */
function refuseOutsideTransaction(model: string | undefined, operation: string): void {
  const label = model ?? "(client)";
  if (process.env.NODE_ENV !== "production" && process.env.RLS_CONTEXT_STRICT === "true") {
    throw new Error(
      `prisma.${label}.${operation} ran on the global client inside an open app transaction. Use the transaction's \`tx\`: the global client runs on another connection and does not roll back with it.`,
    );
  }
  if (process.env.NODE_ENV !== "production" && process.env.DISABLE_RLS_CONTEXT_WARN === "true") return;
  warnOncePerCallSite("prisma query ran on the global client inside an open app transaction", label, operation);
}

/**
 * The array form of `$transaction` on the app client is not one transaction
 * under injection: each element goes through the RLS wrapper as its own batch
 * and commits alone. Lint bans the literal form; this catches a variable, an
 * alias or a script. Strict mode throws, development warns, production runs it
 * as before.
 */
function refuseArrayTransaction(): void {
  if (process.env.RLS_CONTEXT_INJECTION !== "true" || process.env.NODE_ENV === "production") return;
  const message =
    "The array form of prisma.$transaction is not one transaction on the app client: each element commits on its own. Use the callback form.";
  if (process.env.RLS_CONTEXT_STRICT === "true") throw new Error(message);
  warnOncePerCallSite(message, "(client)", "$transaction[]");
}

/** Set the three RLS settings for the rest of `tx`'s transaction, and no longer. */
async function setRlsContext(tx: { $executeRaw: PrismaClient["$executeRaw"] }, ctx: RlsContext): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId}, true), set_config('app.current_role', ${ctx.role}, true), set_config('app.current_student_id', ${ctx.studentId}, true)`;
}

function runWithContext(
  client: PrismaClient,
  ctx: RlsContext,
  args: unknown,
  query: (args: unknown) => Promise<unknown>,
): Promise<unknown> {
  const { userId, role, studentId } = ctx;
  return (async () => {
    // One batch transaction per query: BEGIN, one SELECT carrying all three
    // set_config calls, the query, COMMIT. That is four round trips; folding
    // the set_configs into one statement saves two more. `is_local=true`
    // requires a transaction, which $transaction([...]) provides, and makes
    // Postgres drop the settings at COMMIT, so nothing reaches the next user
    // of the pooled connection. This batch commits on its own: it can never
    // join a caller's transaction, which is why the app client's callback
    // `$transaction` does not come through here (see appTransaction below).
    const results = await client.$transaction([
      client.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true), set_config('app.current_role', ${role}, true), set_config('app.current_student_id', ${studentId}, true)`,
      query(args) as unknown as Prisma.PrismaPromise<unknown>,
    ]);
    return results[results.length - 1];
  })();
}

const rlsExtension = Prisma.defineExtension((client) =>
  client.$extends({
    name: "rls-context",
    query: {
      $allOperations({ args, query, operation, model }) {
        // Gated per-call so the flag can be toggled at runtime without
        // rebuilding the client. No context = unwrapped query (fail-closed
        // under vq_app once Slice C lands; currently a no-op under postgres).
        if (process.env.RLS_CONTEXT_INJECTION !== "true") return query(args);

        // A query on the global client while an app transaction is open runs
        // on another connection, outside the transaction. Strict mode refuses
        // it so a helper that ignores `tx` fails in CI.
        if (isInsideAppTransaction()) refuseOutsideTransaction(model, operation);

        // Fast path: API routes go through `withAuth`, which seeds ALS via
        // `withRlsContext` before ever touching Prisma. No extra awaits.
        const alsCtx = getRlsContext();
        if (alsCtx) {
          return runWithContext(
            client as unknown as PrismaClient,
            alsCtx,
            args,
            query as (args: unknown) => Promise<unknown>,
          );
        }

        // Slow path (Slice B): server components that never hit `withAuth`.
        // The middleware (src/proxy.ts) decoded the session JWT and set
        // `x-vq-*` request headers; we hydrate context from them here.
        return (async () => {
          const headerCtx = await tryLoadContextFromHeaders();
          if (!headerCtx) {
            // Neither ALS nor request headers produced an RLS context. Under
            // `vq_app` this means the query runs with empty GUCs — RLS
            // policies that key off the session silently reject every row.
            // Legitimate cases: migrations, one-off scripts, anonymous
            // pre-login requests. Illegitimate case: an API route using
            // `withErrorHandler` + manual `getSession()` instead of
            // `withAuth` (see fix(rls) commit 0cb9876). Log a dev-only
            // warning with the model + operation so the footgun surfaces
            // immediately next time.
            warnMissingRlsContext(model, operation);
            return query(args);
          }
          return runWithContext(
            client as unknown as PrismaClient,
            headerCtx,
            args,
            query as (args: unknown) => Promise<unknown>,
          );
        })();
      },
    },
  }),
);

/**
 * The owners of the certifications a CertRequirement write touched, so the
 * write-through clears only them (src/lib/chat-context-write-through.ts).
 * The admin client: a lookup of owner ids alone, never returned to a caller,
 * and it must find the owner whatever the writer's RLS context, without
 * taking a second app-pool connection while an interactive transaction holds
 * one. Committed rows only; a miss, an error, or no answer inside
 * CERT_OWNER_LOOKUP_TIMEOUT_MS makes the write clear everyone.
 */
const certificationOwners: CertificationOwners = async (certificationIds) => {
  const rows = await adminClient.certification.findMany({
    where: { id: { in: [...certificationIds] } },
    select: { studentId: true },
  });
  return rows.map((row) => row.studentId);
};

/**
 * The students enrolled in the classes a ClassRequirement write touched, any
 * enrollment status, so the write-through clears only them. Same client and
 * bound as `certificationOwners`; an error or no answer in time makes the
 * write clear everyone.
 */
const classMembers: ClassMembers = async (classIds) => {
  const rows = await adminClient.studentClassEnrollment.findMany({
    where: { classId: { in: [...classIds] } },
    select: { studentId: true },
  });
  return rows.map((row) => row.studentId);
};

const writeThroughLookups: WriteThroughLookups = { certificationOwners, classMembers };

/**
 * Prisma extension: chat-context write-through invalidation.
 *
 * The shared app client is the one boundary EVERY write path crosses — route
 * handlers writing Prisma directly, lib helpers, agent write tools, and
 * background extraction alike — so this is where a write to state Sage's chat
 * context reads drops the student's `chat:*` cache layers (write-through; the
 * TTLs become a backstop instead of the freshness window). Logic lives in
 * src/lib/chat-context-write-through.ts (pure, unit-tested); this hook only
 * awaits the write and applies the resolved invalidation, which is fire-safe
 * by contract — a cache failure never fails the write. Proven end to end by
 * scripts/sage-freshness-eval.mjs (Group B must be FRESH).
 */
const chatContextWriteThroughExtension = Prisma.defineExtension((client) =>
  client.$extends({
    name: "chat-context-write-through",
    query: {
      $allOperations({ args, query, operation, model }) {
        if (!isChatContextWrite(model, operation)) return query(args);
        return (async () => {
          const result = await query(args);
          await applyChatContextWriteThrough(model, operation, args, result, writeThroughLookups);
          return result;
        })();
      },
    },
  }),
);

const globalForPrisma = globalThis as unknown as {
  prismaApp?: PrismaClient;
  prismaAdmin?: PrismaClient;
};

function buildAppClient(): PrismaClient {
  return new PrismaClient();
}

/**
 * The admin client deliberately uses a separate PrismaClient bound to
 * ADMIN_DATABASE_URL when set (Slice C — points at the unrestricted
 * `postgres` role). It falls back to DATABASE_URL for envs where the
 * swap hasn't happened yet, in which case both clients hit the same
 * connection and behave identically at the DB level.
 */
function buildAdminClient(): PrismaClient {
  const adminUrl = process.env.ADMIN_DATABASE_URL;
  // The equality test is `adminUrlMatchesAppUrl`, captured before the pool
  // params were appended — the two URLs are given different pool sizes, so
  // comparing them here would report "different" for what is one database.
  if (adminUrl && !adminUrlMatchesAppUrl) {
    return new PrismaClient({ datasources: { db: { url: adminUrl } } });
  }
  return new PrismaClient();
}

const appClient: PrismaClient = globalForPrisma.prismaApp ?? buildAppClient();
const adminClient: PrismaClient = globalForPrisma.prismaAdmin ?? buildAdminClient();
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaApp = appClient;
  globalForPrisma.prismaAdmin = adminClient;
}

/** Every query wrapped with the RLS context, then the chat-context write-through. */
const extendedAppClient = appClient
  .$extends(rlsExtension)
  .$extends(chatContextWriteThroughExtension);

/**
 * The client app transactions open on: the write-through, and NOT the RLS
 * wrapper. Inside a transaction the context is set once on the transaction's
 * own connection, and a per-query wrapper would move each statement to a
 * batch of its own on another connection.
 */
const transactionClient = appClient.$extends(chatContextWriteThroughExtension);

type CallbackTransactionArgs = Parameters<typeof transactionClient.$transaction>;
/** The `tx` an app-client callback transaction receives. */
export type AppTransactionClient = Parameters<CallbackTransactionArgs[0]>[0];
type CallbackTransactionOptions = NonNullable<CallbackTransactionArgs[1]>;
type TransactionCallback<R> = (tx: AppTransactionClient) => Promise<R>;

/**
 * How long an interactive transaction waits to start: as long as the pool
 * waits for a connection. Prisma's own default is 2 s, which under a class of
 * students fails a transaction while the pool would still have served it.
 */
const TRANSACTION_MAX_WAIT_MS = APP_POOL_TIMEOUT_SECONDS * 1000;

/**
 * How long an interactive transaction may run once it has its connection.
 * Prisma's default is 5 s. These groups are a handful of short sequential
 * queries, each a full round trip, so 5 s is enough on an idle database but
 * tight when a whole class polls at once and every round trip slows. 10 s
 * matches the pool wait, so neither phase is the shorter limit, and still
 * frees a stuck connection well before the next poll wave queues behind it.
 */
const TRANSACTION_TIMEOUT_MS = 10_000;

/**
 * The RLS context a transaction should carry, or null when injection is off.
 * With injection on and no context, strict mode throws here, before any
 * connection is taken; otherwise the transaction runs with no settings, which
 * fails closed under `vq_app`.
 */
async function transactionContext(): Promise<RlsContext | null> {
  if (process.env.RLS_CONTEXT_INJECTION !== "true") return null;
  const ctx = getRlsContext() ?? (await tryLoadContextFromHeaders());
  if (!ctx) warnMissingRlsContext(undefined, "$transaction");
  return ctx;
}

/**
 * The callback form of `prisma.$transaction` on the app client: one real
 * transaction on one connection. Its first statement sets the RLS context
 * with `set_config(..., true)`, which Postgres drops at COMMIT or ROLLBACK, so
 * no statement runs before the context and the context never outlives the
 * transaction. Every statement on `tx` runs on that connection and rolls back
 * with it. The isolation level is the caller's, read committed by default.
 *
 * The identity is fixed when the transaction opens. Statements on `tx` do not
 * read the RLS context again, so a `withRlsContext` or `withStudentRlsContext`
 * wrapped around statements inside the callback changes nothing: they still
 * run as the identity the transaction opened with. (Before DB2, each
 * statement took the context at the moment it ran.) To act as someone else,
 * open a separate transaction outside this one.
 */
async function runCallbackTransaction<R>(
  fn: TransactionCallback<R>,
  options?: CallbackTransactionOptions,
): Promise<R> {
  if (isInsideAppTransaction()) refuseOutsideTransaction(undefined, "$transaction");
  const ctx = await transactionContext();
  return transactionClient.$transaction(
    async (tx) => {
      if (ctx) await setRlsContext(tx, ctx);
      return runInAppTransactionScope(() => fn(tx));
    },
    transactionOptionsWithDefaults(options),
  );
}

/**
 * A callback transaction's options with this file's wait and run limits as
 * defaults. An option passed as `undefined` keeps the default: a plain spread
 * would let it replace the default, and Prisma would then use its own 2 s
 * wait or 5 s run limit.
 */
export function transactionOptionsWithDefaults(options?: CallbackTransactionOptions): CallbackTransactionOptions {
  return {
    maxWait: options?.maxWait ?? TRANSACTION_MAX_WAIT_MS,
    timeout: options?.timeout ?? TRANSACTION_TIMEOUT_MS,
    ...(options?.isolationLevel !== undefined ? { isolationLevel: options.isolationLevel } : {}),
  };
}

function isTransactionCallback(arg: unknown): arg is TransactionCallback<unknown> {
  return typeof arg === "function";
}

/**
 * `prisma.$transaction` on the app client. The callback form becomes one real
 * transaction (runCallbackTransaction). The array form keeps Prisma's own
 * path, where each element is wrapped and commits on its own; lint bans it on
 * the app client outside this file (eslint.config.mjs, appArrayTransaction).
 */
function appTransaction(arg: unknown, options?: CallbackTransactionOptions): Promise<unknown> {
  if (Array.isArray(arg)) {
    try {
      refuseArrayTransaction();
    } catch (error) {
      return Promise.reject(error);
    }
    return extendedAppClient.$transaction(arg, options);
  }
  if (isTransactionCallback(arg)) return runCallbackTransaction(arg, options);
  return Promise.reject(new TypeError("prisma.$transaction takes an array of queries or a callback."));
}

/**
 * App-layer Prisma client. When RLS_CONTEXT_INJECTION=true AND an RLS
 * context is active (populated by withAuth), every query wraps in a
 * transaction that sets the `app.current_*` GUCs. Otherwise queries pass
 * through unwrapped. `$transaction` with a callback is one real transaction
 * with the context set once (appTransaction above); everything else is the
 * extended client unchanged.
 *
 * After Slice C, DATABASE_URL points at the `vq_app` role (no RLS
 * bypass); un-contextualized queries fail-closed.
 */
export const prisma = new Proxy(extendedAppClient, {
  get(target, property) {
    if (property === "$transaction") return appTransaction;
    return Reflect.get(target, property);
  },
});

/**
 * Admin Prisma client — uses ADMIN_DATABASE_URL (postgres credentials)
 * after Slice C. Never injects RLS context. Use from pre-auth routes
 * (login, register, password reset), cron endpoints, public pages, and
 * internal flows that must bypass policies.
 *
 * Before Slice C (ADMIN_DATABASE_URL unset), this falls back to the
 * same DATABASE_URL as `prisma`, so callers get identical behavior
 * today and the eventual swap is a pure env-var change.
 *
 * *** WRITES THROUGH THIS CLIENT BYPASS THE CHAT-CONTEXT WRITE-THROUGH
 * EXTENSION. *** `prismaAdmin` is `adminClient` directly — it is never
 * `.$extends(chatContextWriteThroughExtension)` like `prisma` above is. A
 * write to any model in STUDENT_SCOPED_MODEL_LIST / GLOBAL_MODEL_LIST /
 * Conversation (see src/lib/chat-context-write-through.ts) made through
 * `prismaAdmin` will NOT invalidate the student's cached `chat:*` context —
 * Sage keeps serving stale data for up to the cache's TTL (180-600s).
 * If you add or modify a `prismaAdmin` write that touches a watched model,
 * you must hand-invalidate by calling `invalidateChatContext(studentId)` (or
 * `invalidateAllChatContext()` for a batch/global write) yourself, right
 * after the write resolves. Precedent: POST /api/internal/memory/consolidate
 * (src/app/api/internal/memory/consolidate/route.ts) does exactly this for
 * its `prismaAdmin.$executeRaw` SageMemory updates.
 * (A lint rule to catch an unguarded watched-model write through
 * `prismaAdmin` is a tracked follow-up, not yet implemented — this comment
 * is the only enforcement today.)
 */
export const prismaAdmin: PrismaClient = adminClient;

async function runAppTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  isolationLevel: Prisma.TransactionIsolationLevel,
): Promise<T> {
  if (isInsideAppTransaction()) refuseOutsideTransaction(undefined, "$transaction");
  const ctx = getRlsContext() ?? await tryLoadContextFromHeaders();
  if (!ctx) throw new Error("Authenticated transaction requires RLS context");
  return appClient.$transaction(async (tx) => {
    await setRlsContext(tx, ctx);
    return runInAppTransactionScope(() => work(tx));
  }, { isolationLevel, maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS });
}

/** Interactive transactions must set RLS on the SAME connection as their writes.
 * Do not use the per-query extension inside an interactive transaction.
 * SERIALIZABLE: for writes (src/lib/dashboard/tasks.ts). Reads use
 * withAppReadTransaction. src/lib/dashboard/read-isolation.test.ts pins both.
 */
export async function withAppTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return runAppTransaction(work, Prisma.TransactionIsolationLevel.Serializable);
}

/**
 * A group of reads on one connection with the student's RLS context, at
 * REPEATABLE READ: one snapshot for the whole group, and no serialization
 * failures, which a read-only group would otherwise risk and gain nothing from.
 * Writes skip the chat-context write-through here, as in withAppTransaction.
 */
export async function withAppReadTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return runAppTransaction(work, Prisma.TransactionIsolationLevel.RepeatableRead);
}
