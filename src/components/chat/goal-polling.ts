import { apiFetch } from "@/lib/api";

/** Checks after a reply: five, three seconds apart, so about 15 seconds in all. */
const CHECK_INTERVAL_MS = 3000;
const MAX_CHECKS = 5;

/** Whether the list holds a goal that names the reply as its source. */
function namesReply(goals: readonly unknown[], replyId: string): boolean {
  return goals.some(
    (goal) => typeof goal === "object" && goal !== null && "sourceMessageId" in goal && goal.sourceMessageId === replyId,
  );
}

/**
 * After a reply, reads the student's goals every few seconds and hands each
 * list over, so the chat can rebuild every receipt with the reload's rule.
 * Each check begins its read (`beginRead`) before it fetches, so the newest
 * read can win. Stops once a goal names the reply, or after the last check.
 * Serial, so slow responses cannot overlap or outlive their owner.
 */
export function startGoalChecks(
  replyId: string,
  beginRead: () => (goals: readonly unknown[]) => void,
): () => void {
  const controller = new AbortController();
  let checks = 0;
  let timer: ReturnType<typeof setTimeout>;

  async function check() {
    checks++;
    const applyGoals = beginRead();
    try {
      const response = await apiFetch("/api/goals", { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.ok) {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (Array.isArray(data.goals)) {
          applyGoals(data.goals);
          if (namesReply(data.goals, replyId)) return;
        }
      }
    } catch {
      // Goal extraction is best-effort; the next check, or the next reply's, reads again.
    }
    if (!controller.signal.aborted && checks < MAX_CHECKS) {
      timer = setTimeout(check, CHECK_INTERVAL_MS);
    }
  }

  timer = setTimeout(check, CHECK_INTERVAL_MS);
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
