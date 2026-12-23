import { prisma } from "@/lib/db";
import { errorForLog } from "@/lib/log-error";
import { studentLogKey } from "@/lib/log-keys";
import { logger } from "@/lib/logger";
import { updateProgression } from "./service";
import type { ProgressionState } from "./engine";

interface AwardEventParams {
  studentId: string;
  eventType: string;
  sourceType: string;
  sourceId: string;
  xp: number;
  metadata?: Record<string, unknown>;
  /** Mutation to apply to the progression state snapshot (same as engine functions). */
  mutate?: (state: ProgressionState) => void;
  /**
   * What a REAL failure does, in the ledger or the state snapshot. `true`
   * rethrows it. `false` logs it and returns `false`, which then reads the
   * same as "already awarded": right when the award is a side effect the
   * caller must survive, wrong when the caller retries, rolls back or reports
   * on failure. Required, so each caller decides: a hidden default of `false`
   * cost certifications their retry (PR #346). A duplicate returns `false`
   * either way.
   */
  rethrowOnFailure: boolean;
}

/**
 * Award a progression event with idempotency.
 *
 * 1. Inserts a ProgressionEvent row unless one with the same key exists
 * 2. If it exists (unique constraint), returns false (no-op). A failure
 *    follows `rethrowOnFailure`
 * 3. If new, updates the Progression state snapshot via updateProgression().
 *    A failure removes the event row again, then follows `rethrowOnFailure`
 * 4. Returns true if newly awarded
 *
 * Usage:
 *   const awarded = await awardEvent({
 *     studentId: session.id,
 *     eventType: "chat_session",
 *     sourceType: "conversation",
 *     sourceId: conversationId,
 *     xp: 10,
 *     mutate: (state) => recordChatSession(state),
 *     rethrowOnFailure: false,
 *   });
 */
export async function awardEvent({
  studentId,
  eventType,
  sourceType,
  sourceId,
  xp,
  metadata,
  mutate,
  rethrowOnFailure,
}: AwardEventParams): Promise<boolean> {
  // For the log lines below. Never log `sourceId`: goal awards and finishing
  // orientation build it from the student id.
  const about = { eventType, sourceType, student: studentLogKey(studentId) };
  let createdEventId: string;
  try {
    // ON CONFLICT DO NOTHING, not an insert that fails. Most calls are repeats
    // (the app shell checks in on every page load), and a failed insert writes
    // an ERROR to the Postgres log each time, which buries the real ones.
    const [created] = await prisma.progressionEvent.createManyAndReturn({
      data: [
        {
          studentId,
          eventType,
          sourceType,
          sourceId,
          xp,
          metadata: metadata ? JSON.stringify(metadata) : null,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    // No row back = already awarded (idempotent)
    if (!created) return false;
    createdEventId = created.id;
  } catch (err) {
    logger.error("Failed to create progression event", { ...about, error: errorForLog(err) });
    if (rethrowOnFailure) throw err;
    return false;
  }

  // Update the progression state snapshot. The event row is the idempotency
  // key, so it is created first — but that means a failure here would otherwise
  // be unrecoverable: a retry finds the row already there (returns false)
  // and skips the mutation forever, leaving the event recorded with no
  // XP/state change. Roll the event row back on failure so a retry re-applies
  // both. (A single $transaction would be cleaner, but updateProgression uses
  // optimistic version-locking with internal retries that don't compose with
  // an interactive transaction.)
  if (mutate) {
    try {
      await updateProgression(studentId, mutate);
    } catch (err) {
      await prisma.progressionEvent
        .delete({ where: { id: createdEventId } })
        .catch((rollbackErr) =>
          logger.error("Failed to roll back progression event after update failure", {
            ...about,
            eventId: createdEventId,
            error: errorForLog(rollbackErr),
          }),
        );
      if (rethrowOnFailure) throw err;
      logger.error("Failed to update progression for an event", { ...about, error: errorForLog(err) });
      return false;
    }
  }

  return true;
}

/**
 * Get recent progression events for a student.
 */
export async function getRecentEvents(studentId: string, limit = 20) {
  return prisma.progressionEvent.findMany({
    where: { studentId },
    orderBy: { occurredAt: "desc" },
    take: limit,
    select: {
      eventType: true,
      sourceType: true,
      xp: true,
      occurredAt: true,
    },
  });
}
