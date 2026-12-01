/**
 * Browser harness for the app shell. e2e/nav-shell-fit.spec.ts bundles this with esbuild
 * (next/link, next/image and next/navigation swapped for the stubs beside it) and the app's
 * compiled stylesheet, then measures the phone top bar and the sidebar. The query string picks
 * the role, the current path and the student's nav phase. No app server or login is involved.
 */
import { createRoot } from "react-dom/client";
import NavBar from "@/components/ui/NavBar";
import type { NavPhase } from "@/lib/nav-progression";

const params = new URLSearchParams(window.location.search);
const role = params.get("role") ?? "student";
const name = params.get("name") ?? "Student";
const phase = Number(params.get("phase") ?? "3") as NavPhase;

window.fetch = async () => new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), { status: 200 });

createRoot(document.getElementById("root")!).render(
  <NavBar studentName={name} role={role} navPhase={phase} orientationComplete={params.get("oriented") === "1"} />,
);
