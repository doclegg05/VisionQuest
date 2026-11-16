import type { QueryClient } from "@tanstack/react-query";
import type { TaskDto, TaskPage } from "./tasks";

export const dashboardKey = (sessionId: string) => ["dashboard", sessionId] as const;
export const taskKey = (sessionId: string) => [...dashboardKey(sessionId), "tasks"] as const;
/**
 * How the open dashboard keeps itself current. The interval is the backstop,
 * not the main path: the student's own change refetches at once, a
 * notification refetches at once (`isNewerThanLoaded`), and coming back to the
 * tab or the network refetches anything older than `staleTime`. What is left
 * for the interval is a change nothing pushes (an instructor verifying a
 * certification, an alert the nightly sweep raises), and two minutes is soon
 * enough for those. Every 30 seconds, four queries at a time, was most of what
 * an idle dashboard cost the database (M2).
 */
export const freshness = { staleTime: 30_000, refetchOnWindowFocus: true, refetchOnReconnect: true, refetchInterval: 120_000, refetchIntervalInBackground: false, retry: 1 } as const;

/** The poll interval in words, for the status line: "2 minutes", "30 seconds". */
export function pollIntervalLabel(intervalMs: number): string {
  const seconds = Math.round(intervalMs / 1000);
  const [count, unit] = seconds % 60 === 0 ? [seconds / 60, "minute"] : [seconds, "second"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/**
 * Whether a notification is newer than the data on screen. Both times are the
 * server's (a notification's `createdAt`, a region's `fetchedAt`), so a
 * student's wrong clock cannot make old news look new. The list the
 * notification provider loads on mount is older than the render, so it never
 * triggers a refetch; a notification pushed afterwards does, once, because the
 * refetch moves `fetchedAt` past it.
 */
export function isNewerThanLoaded(notificationCreatedAt: string | undefined, loadedAt: string | undefined): boolean {
  if (notificationCreatedAt === undefined || loadedAt === undefined) return false;
  const created = Date.parse(notificationCreatedAt);
  const loaded = Date.parse(loadedAt);
  return Number.isFinite(created) && Number.isFinite(loaded) && created > loaded;
}
export class DashboardFetchError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "DashboardFetchError"; }
}
export async function dashboardFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new DashboardFetchError(data.error || "Could not save or load your work. Try again.", response.status);
  return data;
}
export function optimisticTasks(client: QueryClient, key: readonly unknown[], updates: { id: string; patch: Partial<TaskDto> }[]) {
  const snapshots = client.getQueriesData<TaskPage>({ queryKey: key });
  for (const [queryKey, page] of snapshots) {
    if (!page) continue;
    // Preserve membership, ordering, totals and versions until the server confirms.
    client.setQueryData<TaskPage>(queryKey, { ...page, tasks: page.tasks.map((task) => {
      const update = updates.find((u) => u.id === task.id);
      return update ? { ...task, ...update.patch, updatedAt: task.updatedAt } : task;
    }) });
  }
  return () => { for (const [queryKey, page] of snapshots) client.setQueryData(queryKey, page); };
}

/** The task dialog shows its own conflict panel, so a "Refresh" toast would contradict it and invite losing the draft. */
export function shouldShowMutationNotice(error: Error, variables: { quietConflicts?: boolean }): boolean {
  const conflictOrGone = error instanceof DashboardFetchError && (error.status === 409 || error.status === 404);
  return !(variables.quietConflicts && conflictOrGone);
}
