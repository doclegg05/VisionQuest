import { apiFetch } from "@/lib/api";

interface PolledGoal {
  level: string;
  sourceMessageId?: string | null;
}

/**
 * The levels of every goal the newest goal's reply wrote, read from the one
 * response already fetched. A goal that names no reply stands alone.
 */
function levelsFromNewestReply(goals: readonly PolledGoal[]): string[] {
  const newest = goals[goals.length - 1];
  const reply = newest.sourceMessageId;
  if (!reply) return [newest.level];
  return goals.filter((goal) => goal.sourceMessageId === reply).map((goal) => goal.level);
}

/** Poll serially so slow responses cannot overlap or outlive their owner. */
export function startGoalPolling(
  previousCount: number,
  onCaptured: (levels: string[]) => void,
): () => void {
  const controller = new AbortController();
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout>;

  async function poll() {
    attempts++;
    try {
      const response = await apiFetch("/api/goals", { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.ok) {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (Array.isArray(data.goals) && data.goals.length > previousCount) {
          onCaptured(levelsFromNewestReply(data.goals));
          return;
        }
      }
    } catch {
      // Goal extraction is best-effort; retry within the bounded budget.
    }
    if (!controller.signal.aborted && attempts < 5) {
      timer = setTimeout(poll, 3000);
    }
  }

  timer = setTimeout(poll, 3000);
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
