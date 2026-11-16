/**
 * Rows more than one part of a student request needs, read once per request.
 *
 * The student layout and the dashboard page are separate server components.
 * Next gives them no way to hand each other a value, so each used to read the
 * same rows for itself: the planning-goal count three times, the progression
 * row twice, and so on. A caller asks `studentRequestReads` for the handle and
 * calls the reader it needs; the first call in a request sends the query and
 * every later call in that request gets the same promise.
 *
 * What scopes it: the object `headers()` resolves to. Next keeps one per
 * request and resolves every `headers()` call in that request to it (the same
 * anchor `src/lib/db.ts` reads its RLS context from), so a `WeakMap` keyed on
 * it lives exactly as long as the request. It is not `React.cache`, because a
 * route handler has no React request to scope that to. Outside a request (a
 * script, a job, a unit test) there is no anchor and nothing is memoized.
 *
 * It is not a cache: nothing here outlives the request, so nothing can be
 * stale and nothing needs clearing after a write. Readers are lazy: a row
 * nobody asks for is never read.
 */
import { prisma } from "@/lib/db";
import { GOAL_PLANNING_STATUSES } from "@/lib/goals";
import { countStudentVisibleAlerts } from "@/lib/student-alerts";

/** Wraps a loader so it runs at most once; every caller gets the first call's promise, a rejection included. */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= load();
    return pending;
  };
}

async function readPlanningGoalCount(studentId: string) {
  return prisma.goal.count({ where: { studentId, status: { in: [...GOAL_PLANNING_STATUSES] } } });
}

async function readProgression(studentId: string) {
  return prisma.progression.findUnique({ where: { studentId }, select: { state: true } });
}

async function readOrientationDoneCount(studentId: string) {
  return prisma.orientationProgress.count({ where: { studentId, completed: true } });
}

async function readResume(studentId: string) {
  return prisma.resumeData.findUnique({ where: { studentId }, select: { id: true } });
}

async function readApplicationCount(studentId: string) {
  return prisma.application.count({ where: { studentId } });
}

function createStudentRequestReads(studentId: string) {
  return {
    /** Goals in a planning status: what the nav phase, the welcome routing and the next step all count. */
    planningGoalCount: once(() => readPlanningGoalCount(studentId)),
    progression: once(() => readProgression(studentId)),
    orientationDoneCount: once(() => readOrientationDoneCount(studentId)),
    resume: once(() => readResume(studentId)),
    applicationCount: once(() => readApplicationCount(studentId)),
    /** Open alerts the student may see (src/lib/student-alerts.ts). Never cached beyond the request. */
    visibleAlertCount: once(() => countStudentVisibleAlerts(studentId)),
  };
}

export type StudentRequestReads = ReturnType<typeof createStudentRequestReads>;

/** Handles for the requests in flight, each holding one handle per student id. */
const requests = new WeakMap<object, Map<string, StudentRequestReads>>();

/** The object that stands for the current request, or null outside one. */
async function currentRequest(): Promise<object | null> {
  try {
    const { headers } = await import("next/headers");
    return await headers();
  } catch {
    // `headers()` throws outside a request scope. There is then nothing to
    // scope a memo to, so the caller gets a handle of its own.
    return null;
  }
}

/**
 * The shared reads for one student in the current request. Keyed by student
 * id inside the request, so a request that touches two students never hands
 * one the other's rows.
 */
export async function studentRequestReads(studentId: string): Promise<StudentRequestReads> {
  const request = await currentRequest();
  if (!request) return createStudentRequestReads(studentId);
  const forRequest = requests.get(request) ?? new Map<string, StudentRequestReads>();
  if (!requests.has(request)) requests.set(request, forRequest);
  const existing = forRequest.get(studentId);
  if (existing) return existing;
  const created = createStudentRequestReads(studentId);
  forRequest.set(studentId, created);
  return created;
}
