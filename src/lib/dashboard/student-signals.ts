/**
 * A student's slow dashboard signals, kept between that student's requests.
 *
 * "Slow" means it changes when the student or an instructor does something
 * the app records, and not otherwise: the readiness score and its inputs, the
 * goal counts, career discovery, the next orientation items, and the records
 * the overview summarises. The dashboard page reads all of it, and the open
 * dashboard asks for it again on every poll.
 *
 * What is NOT kept, ever: alerts, tasks, the next appointment, saved jobs and
 * applications. `readStudentSupport` and `readStudentOverview` read those from
 * the database on every call (student-signals.test.ts pins it).
 *
 * The rules this cache keeps:
 * - Own session only. Every function takes the verified session and reads for
 *   `session.id`. There is no student id parameter, so a staff caller cannot
 *   name a student and be served, or fill, that student's entry. A session
 *   that is not a plain student account (staff, or a demo account, whose rows
 *   are reset outside the app client) is never cached at all.
 * - One student, one entry. The key is the student's id
 *   (`studentDashboardKey`), so no value crosses students.
 * - Never an empty or failed read. In production a query that lost its RLS
 *   context returns no rows. Signals are kept only when the student's own
 *   Progression row was read, and the overview only when one of the student's
 *   records was there; a failed read rejects and stores nothing.
 * - Cleared by the write, not only by the clock. A write through the app
 *   client to a row these read drops the student's entry at once
 *   (src/lib/chat-context-write-through.ts). The TTL bounds a write that does
 *   not go through it; none is known for these tables.
 *
 * `fetchStudentReadinessData` and `getStudentNextStep` cache nothing: this is
 * the only place their results are kept, and only for the student themselves.
 */
import type { Session } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { fetchStudentReadinessData, type StudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import {
  readDiscoverySignals,
  type DiscoverySignals,
  type GoalSignals,
  type NextStepReads,
} from "@/lib/progression/student-next-step";
import { cachedWhen } from "./cached-when";
import { readOrientationItemCount } from "./global-rows";
import { readGoalFacts } from "./goal-facts";
import { studentDashboardKey, type StudentDashboardEntry } from "./invalidation";
import { overviewFrom, readOverviewFacts, type DashboardOverview, type OverviewFacts, type OverviewReads } from "./readers";
import { once, studentRequestReads } from "./request-reads";
import { readNextOrientationItems, readSupport, type DashboardSupport, type OrientationItemSummary, type SupportReads } from "./support";

/**
 * How long a student's entry is trusted when no write has cleared it. It is
 * longer than the dashboard's poll interval on purpose: a shorter one expires
 * between polls, and the open dashboard then re-reads every slow signal each
 * time it polls. Writes clear the entry at once, so this bounds only a change
 * made outside the app client.
 */
export const STUDENT_SIGNALS_TTL_SECONDS = 600;

/** The part of a session that decides whose entry this is and whether it may be kept. */
type Viewer = Pick<Session, "id" | "role" | "demoAccount">;

export interface StudentSignals {
  readiness: StudentReadinessData;
  goals: GoalSignals;
  discovery: DiscoverySignals;
  nextOrientationItems: OrientationItemSummary[];
  /** The student's Progression row was read: proof this read saw the student's rows. */
  sawStudentRows: boolean;
}

/** The viewer's own cache key, or null when nothing may be kept for this session. */
function ownKey(viewer: Viewer, entry: StudentDashboardEntry): string | null {
  if (viewer.role !== "student" || viewer.demoAccount !== undefined) return null;
  return studentDashboardKey(viewer.id, entry);
}

async function loadStudentSignals(studentId: string): Promise<StudentSignals> {
  const reads = await studentRequestReads(studentId);
  const goalFacts = once(() => readGoalFacts(studentId));
  const [progression, readiness, goals, discovery, nextOrientationItems] = await Promise.all([
    reads.progression(),
    fetchStudentReadinessData(studentId, {
      progression: reads.progression,
      orientationDoneCount: reads.orientationDoneCount,
      orientationTotalCount: readOrientationItemCount,
      resumeData: reads.resume,
      bhagCompleted: async () => (await goalFacts()).bhagCompleted,
    }),
    goalFacts(),
    readDiscoverySignals(studentId),
    readNextOrientationItems(studentId),
  ]);
  return {
    readiness,
    goals: {
      goalCount: goals.goalCount,
      monthlyGoalCount: goals.monthlyGoalCount,
      sageProposedUnconfirmedGoalCount: goals.sageProposedUnconfirmedGoalCount,
      completedMilestoneCount: goals.completedMilestoneCount,
    },
    discovery,
    nextOrientationItems,
    sawStudentRows: progression !== null,
  };
}

/** The signed-in student's slow signals: from memory when kept, from the database otherwise. */
export function readStudentSignals(viewer: Viewer): Promise<StudentSignals> {
  const key = ownKey(viewer, "signals");
  if (key === null) return loadStudentSignals(viewer.id);
  return cachedWhen(key, STUDENT_SIGNALS_TTL_SECONDS, () => loadStudentSignals(viewer.id), (signals) => signals.sawStudentRows);
}

async function loadOverviewFacts(studentId: string): Promise<OverviewFacts> {
  const reads = await studentRequestReads(studentId);
  return readOverviewFacts(studentId, { resume: reads.resume });
}

/** The records the signed-in student's overview summarises, apart from the live application count. */
export function readStudentOverviewFacts(viewer: Viewer): Promise<OverviewFacts> {
  const key = ownKey(viewer, "overview");
  if (key === null) return loadOverviewFacts(viewer.id);
  return cachedWhen(key, STUDENT_SIGNALS_TTL_SECONDS, () => loadOverviewFacts(viewer.id), (facts) => facts.hasStudentRecords);
}

/**
 * The reads `readSupport` should not repeat, from signals already in hand.
 * `live` carries counts the caller shares within its request; the live reads
 * `readSupport` makes itself (alerts, appointment, tasks, saved jobs) are not here.
 */
export function supportReadsFrom(signals: StudentSignals, live: NextStepReads = {}): SupportReads {
  return {
    ...live,
    goalSignals: async () => signals.goals,
    discoverySignals: async () => signals.discovery,
    nextOrientationItems: async () => signals.nextOrientationItems,
  };
}

/** The support region for the signed-in student: slow signals from memory, everything live from the database. */
export async function readStudentSupport(viewer: Viewer, live: NextStepReads = {}): Promise<DashboardSupport> {
  const signals = await readStudentSignals(viewer);
  return readSupport(viewer.id, signals.readiness, supportReadsFrom(signals, live));
}

/** The overview region for the signed-in student: slow records from memory, the application count live. */
export async function readStudentOverview(viewer: Viewer, live: Pick<OverviewReads, "applicationCount"> = {}): Promise<DashboardOverview> {
  const [facts, applications] = await Promise.all([
    readStudentOverviewFacts(viewer),
    live.applicationCount?.() ?? prisma.application.count({ where: { studentId: viewer.id } }),
  ]);
  return overviewFrom(facts, applications);
}
