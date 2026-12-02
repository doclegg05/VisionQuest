/**
 * The shape of one database probe (RH1). Probes are plain data, one per RLS
 * shape, in rls-probe-tables.ts and rls-probe-relations.ts; the database test
 * (permission-table-rls.db.test.ts) runs them.
 */
import type { PrismaClient } from "@prisma/client";
import { PROBE_TEXT, type OwnerKey, type ProbeRow, type Tx, type World } from "./rls-probes";

/** Fixtures beyond the shared world: the employer and lead connections use, and the advisor appointments name. */
export interface Extras {
  readonly jobLeadInsert: string;
  readonly employerId: string;
  /** The outside instructor. */
  readonly advisorId: string;
}

/** Everything a probe function may need, passed in one value so no probe closes over state. */
export interface ProbeContext {
  readonly db: PrismaClient;
  readonly world: World;
  readonly suffix: string;
  readonly extras: Extras;
}

export type InsertVariant = "plain" | "proposed" | "not-proposed";

export interface Probe {
  readonly seed: (ctx: ProbeContext) => Promise<ProbeRow[]>;
  readonly read: (tx: Tx, ids: string[]) => Promise<Array<{ id: string }>>;
  readonly update?: (tx: Tx, id: string) => Promise<{ count: number }>;
  /** Puts seeded rows back after an update case, so the next case sees the rows the model describes. */
  readonly resetAfterUpdate?: (ctx: ProbeContext, rows: readonly ProbeRow[]) => Promise<void>;
  /** Insert one row about `subjectId` as `actorId`, in the given variant. */
  readonly insert?: (tx: Tx, ctx: ProbeContext, subjectId: string, actorId: string, variant: InsertVariant) => Promise<{ count: number }>;
  readonly insertVariants?: readonly InsertVariant[];
  /** Removes a row the insert made, as the superuser, so a later insert does not collide. */
  readonly cleanInsert?: (ctx: ProbeContext, subjectId: string) => Promise<unknown>;
  /** A fresh row about `subjectId`, made by the superuser, for a delete case. */
  readonly seedOne?: (ctx: ProbeContext, subjectId: string) => Promise<{ id: string }>;
  readonly remove?: (tx: Tx, id: string) => Promise<{ count: number }>;
  /** The facts of a row an insert or a fresh seed makes about `owner`; defaults to a plain person row. */
  readonly rowFor?: (ctx: ProbeContext, owner: OwnerKey, variant: InsertVariant) => ProbeRow;
}

export const byIds = (ids: string[]) => ({ where: { id: { in: ids } }, select: { id: true } }) as const;

export const HORIZON = new Date("2027-01-01T00:00:00Z");

/** Program-wide probe rows carry this title, so cleanup can find them even after a partial seed. */
export function probeTitle(suffix: string): string {
  return `${PROBE_TEXT} ${suffix}`;
}
