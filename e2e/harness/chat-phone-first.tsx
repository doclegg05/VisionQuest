/**
 * Browser harness for the chat page on a phone (SH3). e2e/chat-phone-first.spec.ts bundles this
 * with esbuild (next/link, next/image and next/navigation swapped for the stubs beside it) and
 * the app's compiled stylesheet. Real: NavBar (the top bar and the phone tab bar), ChatPageFrame,
 * ChatWindow with ChatInput, StarterChips and the conversation list. Stand-ins: the server (fetch
 * below answers every request and records it), the page's server component (the intro copy is
 * passed here as the role's chat page passes it), and the student layout's providers, which the
 * chat reads only through context defaults. The <main> classes are the student layout's own;
 * chat-phone-first.test.tsx fails if they drift. Query: `role` and `path`.
 */
import { createRoot } from "react-dom/client";
import NavBar from "@/components/ui/NavBar";
import ChatWindow from "@/components/chat/ChatWindow";
import { ChatPageFrame } from "@/components/chat/ChatPageFrame";
import { getStarterChips, type ChatRole } from "@/lib/chat/commands";

const params = new URLSearchParams(window.location.search);
const role = (params.get("role") ?? "student") as ChatRole;

const INTROS: Record<string, { eyebrow: string; title: string; description: string }> = {
  student: {
    eyebrow: "Sage coaching",
    title: "Talk through the next step",
    description: "Talk with Sage to sort out your goals and get past blockers. Leave with a plan for today.",
  },
  teacher: {
    eyebrow: "Sage for instructors",
    title: "Ask Sage about your class",
    description: "Pull program details, plan interventions, or draft student communications. Slash commands help — try /class or /intervene.",
  },
};

declare global {
  interface Window {
    /** Every URL the page asked the server for, in order. */
    __requests: string[];
    /** The chips this role sees, so the spec can check a chip's text lands in the box. */
    __chips: { label: string; prefill: string }[];
  }
}

window.__requests = [];
window.__chips = getStarterChips(role);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

window.fetch = async (input: RequestInfo | URL) => {
  const url = String(input);
  window.__requests.push(url);
  if (url.startsWith("/api/chat/conversations")) return json({ conversations: [] });
  if (url.startsWith("/api/notifications")) return json({ notifications: [], unreadCount: 0 });
  if (url.startsWith("/api/goals")) return json({ goals: [] });
  // Nothing should send; if something does, it fails rather than streams.
  if (url.startsWith("/api/chat/send")) return json({ error: "harness" }, 500);
  return json({}, 404);
};

createRoot(document.getElementById("root")!).render(
  <>
    <NavBar studentName="Student" role={role} navPhase={3} orientationComplete />
    <main
      id="main-content"
      className="app-main min-h-screen overflow-y-auto pb-28 pt-20 md:ml-[19rem] md:pb-10 md:pr-5 md:pt-5"
    >
      <ChatPageFrame {...(INTROS[role] ?? INTROS.student)}>
        <ChatWindow role={role} />
      </ChatPageFrame>
    </main>
  </>,
);
