import assert from "node:assert/strict";
import { it } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { DashboardFetchError, dashboardKey, freshness, isNewerThanLoaded, optimisticTasks, pollIntervalLabel, shouldShowMutationNotice, taskKey } from "./query";
import type { TaskPage } from "./tasks";

it("optimistic status updates snapshot all affected task pages and roll back without touching another session", () => {
  const client = new QueryClient();
  const page: TaskPage = { tasks: [{ id: "one", studentId: "a", title: "Practice", description: null, personal: true, status: "open", priority: "normal", dueAt: null, completedAt: null, createdAt: "v1", updatedAt: "v1" }], total: 1, page: 1, pageSize: 10, fetchedAt: "now" };
  const a = [...taskKey("a"), { status: "open" }];
  const b = [...taskKey("b"), {}];
  client.setQueryData(a, page); client.setQueryData(b, page);
  const rollback = optimisticTasks(client, taskKey("a"), [{ id: "one", patch: { status: "completed", updatedAt: "invalid" } }]);
  assert.equal(client.getQueryData<TaskPage>(a)?.tasks[0].status, "completed");
  assert.equal(client.getQueryData<TaskPage>(a)?.tasks[0].updatedAt, "v1");
  assert.equal(client.getQueryData<TaskPage>(b)?.tasks[0].status, "open");
  rollback(); assert.deepEqual(client.getQueryData(a), page);
  client.clear();
});
it("keeps freshness bounded and private query scopes distinct", () => {
  assert.notDeepEqual(dashboardKey("one"), dashboardKey("two"));
  assert.equal(freshness.staleTime, 30000);
  assert.equal(freshness.refetchIntervalInBackground, false);
  assert.equal(freshness.refetchOnReconnect, true);
  assert.equal(freshness.refetchOnWindowFocus, true);
});

it("the dialog owns 409 and 404 messaging only when its edit save asked for quiet conflicts", () => {
  const conflict = new DashboardFetchError("A task has changed. Refresh before saving.", 409);
  const gone = new DashboardFetchError("Task not found.", 404);
  assert.equal(shouldShowMutationNotice(conflict, { quietConflicts: true }), false);
  assert.equal(shouldShowMutationNotice(gone, { quietConflicts: true }), false);
  assert.equal(shouldShowMutationNotice(conflict, {}), true);
  assert.equal(shouldShowMutationNotice(new DashboardFetchError("Server error", 500), { quietConflicts: true }), true);
  assert.equal(shouldShowMutationNotice(new Error("offline"), { quietConflicts: true }), true);
});

// F2: four polled queries every 30 seconds was most of what an open dashboard
// cost the database while nobody touched it (M2).
it("polls no more often than every two minutes, and still refetches on focus and reconnect", () => {
  assert.equal(freshness.refetchInterval, 120_000);
  assert.equal(freshness.refetchOnWindowFocus, true);
  assert.equal(freshness.refetchOnReconnect, true);
  assert.equal(freshness.refetchIntervalInBackground, false);
  // Coming back to the tab must refetch data older than this, not wait out the poll.
  assert.ok(freshness.staleTime < freshness.refetchInterval);
});

it("says the poll interval in the words the status line shows", () => {
  assert.equal(pollIntervalLabel(120_000), "2 minutes");
  assert.equal(pollIntervalLabel(60_000), "1 minute");
  assert.equal(pollIntervalLabel(30_000), "30 seconds");
  assert.equal(pollIntervalLabel(1_000), "1 second");
  assert.equal(pollIntervalLabel(freshness.refetchInterval), "2 minutes");
});

it("a notification newer than what the dashboard last loaded is news; an older one is not", () => {
  const loadedAt = "2026-11-15T15:00:00.000Z";
  assert.equal(isNewerThanLoaded("2026-11-15T15:00:05.000Z", loadedAt), true);
  // The list the provider fetches on mount is older than the render that just loaded.
  assert.equal(isNewerThanLoaded("2026-11-15T14:59:00.000Z", loadedAt), false);
  assert.equal(isNewerThanLoaded(loadedAt, loadedAt), false);
  // Nothing to compare: no notification yet, or no data loaded yet.
  assert.equal(isNewerThanLoaded(undefined, loadedAt), false);
  assert.equal(isNewerThanLoaded("2026-11-15T15:00:05.000Z", undefined), false);
  assert.equal(isNewerThanLoaded("not a date", loadedAt), false);
});
