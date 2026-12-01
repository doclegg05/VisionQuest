/**
 * FS10: approving a student's orientation for a seed or the demo.
 *
 * A real student is approved by an instructor through
 * POST /api/teacher/students/[id]/orientation-approval
 * (src/lib/orientation-approval.ts). Seeds, the benchmark cohort, the
 * developer preview and the demo write the approval row with source `seed` or
 * `demo` and save the milestone in the same breath, so no fixture account
 * sits approved but not marked complete, or marked complete with no approval.
 *
 * The approval row's time and the `Student.orientationApprovedAt` mirror are
 * set by the database triggers on insert (migration 20261202120000); nothing
 * here names either.
 *
 * It takes the caller's database client, a transaction or a PrismaClient on
 * a connection that is not under row-level security, because a seed opens
 * its own connection and must not load `@/lib/db`, and the demo writes the
 * approval inside the transaction that creates the account.
 * orientation-approval.ts re-exports both functions; the onboarded guard
 * (orientation-approval.onboarded.test.ts) allows the milestone here too.
 */
import type { Prisma } from "@prisma/client";
import { addOrientationMilestone, createInitialState, parseState, repairOrientationComplete } from "./progression/engine";

/** The sources a seed or the demo may write. `instructor` and `backfill` are not among them. */
export type FixtureApprovalSource = "seed" | "demo";

/** Matches ORIENTATION_COMPLETE_XP in orientation-approval.ts and the 75 addOrientationMilestone adds. */
const MILESTONE_XP = 75;

const MILESTONE_EVENT = { eventType: "orientation_complete", sourceType: "orientation" } as const;

/** The three tables these helpers write. A PrismaClient or a transaction client is one. */
export type FixtureApprovalClient = Pick<Prisma.TransactionClient, "orientationApproval" | "progressionEvent" | "progression">;

/**
 * Approves a fixture student's orientation and saves the milestone. Safe to
 * run again: a second run inserts nothing and changes no state.
 */
export async function approveOrientationForFixture(
  client: FixtureApprovalClient,
  studentId: string,
  source: FixtureApprovalSource,
): Promise<void> {
  await client.orientationApproval.createMany({ data: [{ studentId, source }], skipDuplicates: true });
  const event = await client.progressionEvent.createMany({
    data: [{ studentId, ...MILESTONE_EVENT, sourceId: studentId, xp: MILESTONE_XP }],
    skipDuplicates: true,
  });
  const row = await client.progression.findUnique({ where: { studentId }, select: { state: true, version: true } });
  const state = row ? parseState(row.state) : createInitialState();
  if (row && state.orientationComplete) return;
  // A new event carries the points; an event already there counted them once.
  if (event.count > 0) addOrientationMilestone(state);
  else repairOrientationComplete(state);
  if (!row) {
    await client.progression.create({ data: { studentId, state: JSON.stringify(state) } });
    return;
  }
  await client.progression.update({
    where: { studentId, version: row.version },
    data: { state: JSON.stringify(state), version: { increment: 1 } },
  });
}

/**
 * Takes a fixture student back to before orientation: no approval, no
 * milestone event and no saved progression. The e2e seed uses it for the
 * day-one student, then ends that student's sessions.
 */
export async function removeOrientationApprovalForFixture(client: FixtureApprovalClient, studentId: string): Promise<void> {
  await client.orientationApproval.deleteMany({ where: { studentId } });
  await client.progressionEvent.deleteMany({ where: { studentId, ...MILESTONE_EVENT, sourceId: studentId } });
  await client.progression.deleteMany({ where: { studentId } });
}
