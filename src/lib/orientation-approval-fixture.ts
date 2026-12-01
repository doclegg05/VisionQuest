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
 * Nothing in the app imports this file: orientation-approval-fixture.callers.test.ts
 * pins its callers to the seeds, the demo and the e2e day-one reset. The
 * onboarded guard (orientation-approval.onboarded.test.ts) allows the
 * milestone here too.
 */
import type { Prisma } from "@prisma/client";
import {
  addOrientationMilestone,
  createInitialState,
  parseState,
  repairOrientationComplete,
  type ProgressionState,
} from "./progression/engine";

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
 *
 * The saved progression is read first. A student already marked complete (a
 * demo student the backfill marked, which sets only the flag) gets the
 * approval row and nothing else: inserting the milestone event then would
 * record 75 points the saved state never got. Otherwise the event and the
 * milestone with its points are saved together; an event that already exists
 * gets the flag back without a second award.
 */
export async function approveOrientationForFixture(
  client: FixtureApprovalClient,
  studentId: string,
  source: FixtureApprovalSource,
): Promise<void> {
  await client.orientationApproval.createMany({ data: [{ studentId, source }], skipDuplicates: true });
  const row = await client.progression.findUnique({ where: { studentId }, select: { state: true, version: true } });
  const saved = row ? parseState(row.state) : createInitialState();
  if (row && saved.orientationComplete) return;
  const event = await client.progressionEvent.createMany({
    data: [{ studentId, ...MILESTONE_EVENT, sourceId: studentId, xp: MILESTONE_XP }],
    skipDuplicates: true,
  });
  const next = withMilestone(saved, event.count > 0);
  if (!row) {
    await client.progression.create({ data: { studentId, state: JSON.stringify(next) } });
    return;
  }
  await client.progression.update({
    where: { studentId, version: row.version },
    data: { state: JSON.stringify(next), version: { increment: 1 } },
  });
}

/** A copy of the state with the milestone: with its points when the event is new, the flag alone when not. */
function withMilestone(state: ProgressionState, newEvent: boolean): ProgressionState {
  const next = structuredClone(state);
  if (newEvent) addOrientationMilestone(next);
  else repairOrientationComplete(next);
  return next;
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
