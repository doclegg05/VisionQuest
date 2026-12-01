/**
 * Browser harness for the app shell. e2e/nav-shell-fit.spec.ts bundles this with esbuild
 * (next/link, next/image and next/navigation swapped for the stubs beside it) and the app's
 * compiled stylesheet, then measures the phone top bar and the sidebar. The query string picks
 * the role, the current path, the student's nav phase and whether orientation is locked (FS10). No app server or login is involved.
 */
import { createRoot } from "react-dom/client";
import NavBar from "@/components/ui/NavBar";
import type { NavPhase } from "@/lib/nav-progression";

const params = new URLSearchParams(window.location.search);
const role = params.get("role") ?? "student";
const name = params.get("name") ?? "Student";
const phase = Number(params.get("phase") ?? "3") as NavPhase;

/** The spec answers the sign-out request itself, so it can hold it open and then fail it. */
interface LogoutRequestControl {
  answer: (status: number) => void;
}

declare global {
  interface Window {
    __logoutRequest?: LogoutRequestControl;
  }
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) === "/api/auth/session" && init?.method === "DELETE") {
    return new Promise<Response>((resolve, reject) => {
      window.__logoutRequest = { answer: (status) => resolve(new Response(null, { status })) };
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    });
  }
  return new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), { status: 200 });
};

createRoot(document.getElementById("root")!).render(
  <NavBar
    studentName={name}
    role={role}
    navPhase={phase}
    orientationComplete={params.get("oriented") === "1"}
    orientationLocked={params.get("locked") === "1"}
  />,
);
