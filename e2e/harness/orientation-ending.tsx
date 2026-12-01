/**
 * Browser harness for how orientation ends. e2e/orientation-ending.spec.ts
 * bundles this with esbuild and the app's compiled stylesheet, and renders the
 * real OrientationWelcomeVideo above the real OrientationWizard, as the
 * orientation page does. The API is stubbed per scenario (?scenario=...); no
 * app server or login is involved. The spec reads how many times anything
 * posted to the removed completion route (it must be none) from
 * window.__orientationHarness.
 */
import { createRoot } from "react-dom/client";
import OrientationWelcomeVideo from "@/components/orientation/OrientationWelcomeVideo";
import OrientationWizard from "@/components/orientation/OrientationWizard";
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";

type Scenario = "video-first" | "steps-first" | "sent";

interface HarnessCounts {
  completePosts: number;
}

declare global {
  interface Window {
    __orientationHarness: HarnessCounts;
  }
}

const scenario = (new URLSearchParams(window.location.search).get("scenario") ?? "video-first") as Scenario;
window.__orientationHarness = { completePosts: 0 };

const item = (id: string, label: string, completed: boolean) => ({
  id, label, description: null, section: null, required: true, completed, verificationStatus: null,
});

// Two required items: the welcome video and one step with no form, which the
// wizard shows as a "Mark done" step. In "sent" the video is already watched
// and marking the step sends it to the instructor.
const items = [
  item(WELCOME_VIDEO_ORIENTATION_ITEM_ID, "Watch the VisionQuest welcome video", scenario === "sent"),
  item("tour", "Tour the classroom", false),
];

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  if (url === "/api/orientation" && method === "GET") return json({ items });
  if (url === "/api/orientation" && method === "POST") {
    return json({ data: { pendingVerification: scenario === "sent" } });
  }
  if (url === "/api/orientation/welcome-video") return json({ awarded: true });
  if (url === "/api/orientation/complete") {
    window.__orientationHarness.completePosts += 1;
    return json({ ok: true });
  }
  return json({});
};

createRoot(document.getElementById("root")!).render(
  <>
    <OrientationWelcomeVideo />
    <div className="surface-section p-5">
      <OrientationWizard savedComplete={false} />
    </div>
  </>,
);
