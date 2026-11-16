/**
 * The two reads behind the student layout's one-time gates, remembered once
 * they are satisfied.
 *
 * Every student page runs the layout, and the layout asks two questions that
 * matter only until the answer is yes: has this student set up recovery
 * questions, and have they acknowledged the current Sage notice. For a
 * student past both gates, that was two database reads on every page for an
 * answer that had not changed.
 *
 * Only a satisfied answer is remembered (`cachedWhen`). An unsatisfied
 * student is read from the database on every request, so they are let through
 * on the first request after they satisfy the gate, and no cached "no" can
 * hold them there. A failed read is not remembered.
 *
 * Can a remembered "yes" go stale? Not through the app as it stands:
 * - Recovery questions: the only writer replaces the whole set in one
 *   transaction (src/app/api/settings/security-questions/route.ts), so a
 *   student with a full set keeps a full set.
 * - Sage notice: the acknowledgement's scope is not in CONSENT_SCOPES, so the
 *   self-service revoke route cannot revoke it (src/lib/consent.ts). A new
 *   notice version is a new cache key, so every student is asked again at once.
 * The TTL bounds anything that changes a row outside the app.
 *
 * Keys carry the student id first, so one student's answer is never served to
 * another and `forgetStudentGates` can drop one student's answers.
 */
import { invalidatePrefix } from "@/lib/cache";
import { hasAcknowledgedSageNotice } from "@/lib/consent";
import { prisma } from "@/lib/db";
import { needsRecoverySetup } from "@/lib/security-questions";
import { cachedWhen } from "./cached-when";

const GATE_KEY_PREFIX = "student-gate:";
/** How long a satisfied gate is trusted before the database is asked again. */
const SATISFIED_GATE_TTL_SECONDS = 600;

const gateKey = (studentId: string, gate: string) => `${GATE_KEY_PREFIX}${studentId}:${gate}`;

async function findRecoveryQuestionKeys(studentId: string): Promise<string[]> {
  const answers = await prisma.securityQuestionAnswer.findMany({
    where: { studentId },
    select: { questionKey: true },
  });
  return answers.map((answer) => answer.questionKey);
}

/**
 * The keys of the recovery questions the student has answered, for
 * `needsRecoverySetup`. Remembered only once that same predicate says no
 * setup is needed, so the cache and the gate cannot disagree about what
 * "satisfied" means. A demo account's exemption is the layout's to apply;
 * here every student is judged on their keys alone.
 */
export function readRecoveryQuestionKeys(studentId: string): Promise<string[]> {
  return cachedWhen(
    gateKey(studentId, "recovery-questions"),
    SATISFIED_GATE_TTL_SECONDS,
    () => findRecoveryQuestionKeys(studentId),
    (questionKeys) => !needsRecoverySetup({ questionKeys }),
  );
}

/**
 * Whether the student has acknowledged this version of the Sage notice, for
 * `needsSageNotice`. Remembered only once they have. Wraps
 * `hasAcknowledgedSageNotice`; the read itself is unchanged.
 */
export function readSageNoticeAcknowledged(studentId: string, version: string): Promise<boolean> {
  return cachedWhen(
    gateKey(studentId, `sage-notice:${version}`),
    SATISFIED_GATE_TTL_SECONDS,
    () => hasAcknowledgedSageNotice(studentId, version),
    (acknowledged) => acknowledged,
  );
}

/** Drops what is remembered about one student's gates, so the next request asks the database. */
export function forgetStudentGates(studentId: string): void {
  invalidatePrefix(`${GATE_KEY_PREFIX}${studentId}:`);
}
