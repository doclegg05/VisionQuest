/**
 * Browser harness for the Goals page's first-goal and removal wiring (FS8).
 * e2e/goals-fs8.spec.ts bundles this with esbuild (next/link and
 * next/navigation swapped for the stubs in next-stubs/, which record router
 * calls on window.__routerCalls) and the app's compiled stylesheet.
 *
 * Query `case`:
 * - `empty`: the empty page's form. POST /api/goals is held until the spec
 *   calls window.__releaseCreate(), or fails at once when `create=fail`.
 * - `proposed`: the board, through GoalsBoard, with one goal Sage wrote down.
 *   PATCH /api/goals/:id answers with the goal abandoned.
 * - `saved`: the notice shown after the first save (open with `&saved=1`).
 * Every request is recorded on window.__goalRequests as "METHOD url".
 */
import { createRoot } from "react-dom/client";
import { GoalsEmptyState } from "@/components/goals/GoalsEmptyState";
import { GoalsBoard } from "@/components/goals/GoalsBoard";
import { SavedGoalNotice } from "@/components/goals/SavedGoalNotice";
import { goal } from "@/components/goals/__tests__/fixtures";

declare global {
  interface Window {
    __goalRequests?: string[];
    __releaseCreate?: () => void;
  }
}

const params = new URLSearchParams(window.location.search);
const harnessCase = params.get("case") ?? "empty";
const createFails = params.get("create") === "fail";

const savedGoal = { ...goal("b1", "bhag", "welder"), createdAt: new Date().toISOString() };

window.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? "GET";
  window.__goalRequests = [...(window.__goalRequests ?? []), `${method} ${url}`];
  if (method === "POST" && url === "/api/goals") {
    if (createFails) return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500 });
    return new Promise<Response>((resolve) => {
      window.__releaseCreate = () => resolve(new Response(JSON.stringify({ goal: savedGoal }), { status: 201 }));
    });
  }
  if (method === "PATCH") {
    return new Response(JSON.stringify({ goal: { ...goal("m1", "monthly", "Get my GED"), status: "abandoned" } }), { status: 200 });
  }
  return new Response("{}", { status: 200 });
};

function Harness() {
  if (harnessCase === "proposed") {
    return <GoalsBoard goals={[goal("m1", "monthly", "Get my GED", { status: "proposed" })]} goalPlans={[]} />;
  }
  if (harnessCase === "saved") return <SavedGoalNotice content="welder" />;
  return <GoalsEmptyState />;
}

createRoot(document.getElementById("root")!).render(<Harness />);
