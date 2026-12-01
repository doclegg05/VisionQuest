/**
 * The orientation approval rule and its words, with no database import, so
 * the instructor's screen and the approve route say the same thing (FS10).
 *
 * The rule: every REQUIRED orientation item has a completed row. A step the
 * student sent for the instructor's check is not completed yet.
 */
import { ORIENTATION_PENDING_STATUS } from "@/lib/progression/orientation-waiting";

/** Where a student stands against the rule. */
export interface OrientationReadiness {
  /** Required items with no completed row, pending ones included. */
  readonly missingRequired: number;
  /** Of those, the ones the student sent for the instructor's check. */
  readonly waitingForCheck: number;
}

interface RuleItem {
  readonly id: string;
  readonly required: boolean;
}

interface RuleProgress {
  readonly itemId: string;
  readonly completed: boolean;
  readonly verificationStatus: string | null;
}

/** The rule, counted from the item list and the student's progress rows. */
export function readinessFromItems(items: readonly RuleItem[], progress: readonly RuleProgress[]): OrientationReadiness {
  const byItem = new Map(progress.map((row) => [row.itemId, row]));
  const missing = items.filter((item) => item.required && !byItem.get(item.id)?.completed);
  const waitingForCheck = missing.filter((item) => byItem.get(item.id)?.verificationStatus === ORIENTATION_PENDING_STATUS).length;
  return { missingRequired: missing.length, waitingForCheck };
}

function stepCount(count: number): string {
  return `${count} ${count === 1 ? "step" : "steps"}`;
}

/** What still stands in the way, in plain words for the instructor. Empty when nothing does. */
export function readinessSentences({ missingRequired, waitingForCheck }: OrientationReadiness): string {
  const notDone = missingRequired - waitingForCheck;
  const parts: string[] = [];
  if (waitingForCheck > 0) {
    parts.push(`${stepCount(waitingForCheck)} still ${waitingForCheck === 1 ? "needs" : "need"} your check.`);
  }
  if (notDone > 0) parts.push(`The student still has ${stepCount(notDone)} to finish.`);
  return parts.join(" ");
}

/** The approve route's refusal while the rule does not hold. */
export function notReadyMessage(readiness: OrientationReadiness): string {
  return `Orientation is not ready to approve. ${readinessSentences(readiness)}`;
}
