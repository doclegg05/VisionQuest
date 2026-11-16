/**
 * An in-memory stand-in for the two Prisma clients, used only by
 * auth.session-events.test.ts. It models just enough of the Student table for
 * the real password, status, offboarding and promotion code to run against it.
 *
 * Two things about it are deliberate:
 *
 *   - A write is not visible to other readers until it commits. A write made
 *     inside `$transaction(async (tx) => ...)` commits when the callback
 *     returns, as in Postgres, and not when the statement runs.
 *   - `beforeNextCommit` runs a callback at the last moment before a write
 *     commits. The test uses it to land a second request while the write is
 *     still on its way, which is what shows whether the code dropped the
 *     cached session row AFTER its write committed or too early.
 *
 * Authorization is not modelled: a relation filter such as "in a class this
 * teacher instructs" matches every row. Those rules have their own tests.
 */

export interface AccountRow {
  id: string;
  studentId: string;
  email: string | null;
  displayName: string;
  role: string;
  sessionVersion: number;
  isActive: boolean;
  demoAccount: string | null;
  mustChangePassword: boolean;
  passwordHash: string | null;
  mfaEnabled: boolean;
  offboardedAt: Date | null;
  securityQuestionAnswers: ReadonlyArray<{ questionKey: string; answerHash: string }>;
  /** Columns a write may set that this file does not name. */
  [column: string]: unknown;
}

export interface ResetLinkRow {
  id: string;
  tokenHash: string;
  studentId: string;
  usedAt: Date | null;
  expiresAt: Date;
  [column: string]: unknown;
}

type Columns = Readonly<Record<string, unknown>>;

interface WhereArgs {
  where: Columns;
}

interface WriteArgs extends WhereArgs {
  data: Columns;
}

/** Where account reads come from and where account writes go. */
interface AccountView {
  rows(): AccountRow[];
  put(row: AccountRow): Promise<void>;
}

/** Everything the stand-in holds. Only committed rows live here. */
interface Store {
  readonly accounts: Map<string, AccountRow>;
  readonly revokedTokens: Set<string>;
  resetLinks: ResetLinkRow[];
  /** Armed by the test; run once, at the last moment before a write is visible. */
  beforeCommit: (() => Promise<void>) | null;
}

function isColumns(value: unknown): value is Columns {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function parts(value: unknown): Columns[] {
  return Array.isArray(value) ? value.filter(isColumns) : [];
}

/** Whether a row meets a Prisma `where`. Scalars, AND and OR only. */
function matches(row: Columns, where: Columns): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (key === "AND") return parts(expected).every((part) => matches(row, part));
    if (key === "OR") return parts(expected).some((part) => matches(row, part));
    // A relation or comparison filter: not modelled, so it never excludes.
    if (isColumns(expected)) return true;
    return row[key] === expected;
  });
}

function isIncrement(value: unknown): value is { increment: number } {
  return isColumns(value) && typeof value.increment === "number";
}

/** The row after a Prisma `data` is applied. `{ increment }` is understood for the session version. */
function withChanges(row: AccountRow, data: Columns): AccountRow {
  const { sessionVersion, ...rest } = data;
  const next = isIncrement(sessionVersion)
    ? row.sessionVersion + sessionVersion.increment
    : typeof sessionVersion === "number"
      ? sessionVersion
      : row.sessionVersion;
  return { ...row, ...rest, sessionVersion: next };
}

function studentTable(view: AccountView) {
  const find = (where: Columns): AccountRow | null => view.rows().find((row) => matches(row, where)) ?? null;
  const copyOf = (row: AccountRow | null): AccountRow | null => (row ? { ...row } : null);
  return {
    findUnique: async ({ where }: WhereArgs) => copyOf(find(where)),
    findFirst: async ({ where }: WhereArgs) => copyOf(find(where)),
    update: async ({ where, data }: WriteArgs) => {
      const row = find(where);
      if (!row) throw Object.assign(new Error("No record was found for an update."), { code: "P2025" });
      const next = withChanges(row, data);
      await view.put(next);
      return { ...next };
    },
    updateMany: async ({ where, data }: WriteArgs) => {
      const hits = view.rows().filter((row) => matches(row, where));
      for (const row of hits) await view.put(withChanges(row, data));
      return { count: hits.length };
    },
  };
}

function resetLinkTable(store: Store) {
  return {
    findUnique: async ({ where }: WhereArgs) => {
      const link = store.resetLinks.find((row) => matches(row, where));
      if (!link) return null;
      const student = store.accounts.get(link.studentId);
      return { ...link, student: student ? { ...student } : null };
    },
    updateMany: async ({ where, data }: WriteArgs) => {
      const hits = store.resetLinks.filter((row) => matches(row, where));
      store.resetLinks = store.resetLinks.map((row) => (hits.includes(row) ? { ...row, ...data } : row));
      return { count: hits.length };
    },
    deleteMany: async ({ where }: WhereArgs) => {
      const kept = store.resetLinks.filter((row) => !matches(row, where));
      const count = store.resetLinks.length - kept.length;
      store.resetLinks = kept;
      return { count };
    },
  };
}

function revocationTable(revokedTokens: Set<string>) {
  return {
    findUnique: async ({ where }: WhereArgs) =>
      typeof where.tokenHash === "string" && revokedTokens.has(where.tokenHash) ? { tokenHash: where.tokenHash } : null,
    create: async ({ data }: { data: { tokenHash: string } }) => {
      revokedTokens.add(data.tokenHash);
      return data;
    },
  };
}

function tables(store: Store, view: AccountView) {
  return {
    student: studentTable(view),
    passwordResetToken: resetLinkTable(store),
    sageConfirmationUse: revocationTable(store.revokedTokens),
  };
}

/** Runs the armed callback once, at the last moment before a write is visible. */
async function lastMomentBeforeCommit(store: Store): Promise<void> {
  const land = store.beforeCommit;
  store.beforeCommit = null;
  if (land) await land();
}

/** A write outside a transaction commits on its own. */
function committedView(store: Store): AccountView {
  return {
    rows: () => [...store.accounts.values()],
    put: async (row) => {
      await lastMomentBeforeCommit(store);
      store.accounts.set(row.id, row);
    },
  };
}

/** `$transaction`: the callback's account writes become visible together, when it returns. */
async function runTransaction(store: Store, work: unknown): Promise<unknown> {
  // The array form: each statement was already issued on its own.
  if (Array.isArray(work)) return Promise.all(work);
  if (typeof work !== "function") throw new Error("This stand-in does not know that $transaction form");

  const written = new Map<string, AccountRow>();
  const inTransaction: AccountView = {
    rows: () => [...store.accounts.values()].map((row) => written.get(row.id) ?? row),
    put: async (row) => {
      written.set(row.id, row);
    },
  };
  const result: unknown = await work(tables(store, inTransaction));
  await lastMomentBeforeCommit(store);
  for (const row of written.values()) store.accounts.set(row.id, row);
  return result;
}

export function createFakeDatabase() {
  const store: Store = { accounts: new Map(), revokedTokens: new Set(), resetLinks: [], beforeCommit: null };

  return {
    /** What both `prisma` and `prismaAdmin` are in the test. */
    client: {
      ...tables(store, committedView(store)),
      $transaction: (work: unknown) => runTransaction(store, work),
    },
    addAccount(row: AccountRow): AccountRow {
      store.accounts.set(row.id, row);
      return row;
    },
    account(id: string): AccountRow {
      const row = store.accounts.get(id);
      if (!row) throw new Error("The test asked for an account it never made");
      return { ...row };
    },
    addResetLink(link: ResetLinkRow): void {
      store.resetLinks = [...store.resetLinks, link];
    },
    /** Arms `land` to run once, just before the next account write commits. */
    beforeNextCommit(land: () => Promise<void>): void {
      store.beforeCommit = land;
    },
  };
}
