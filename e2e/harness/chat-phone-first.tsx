/**
 * Browser harness for the chat page on a phone (SH3). e2e/chat-phone-first.spec.ts bundles this
 * with esbuild (next/link, next/image and next/navigation swapped for the stubs beside it) and
 * the app's compiled stylesheet.
 *
 * Real: NavBar (the top bar and the phone tab bar), ChatPageFrame, ChatWindow with ChatInput,
 * StarterChips and the conversation list, DemoAccountProvider and DemoPrivacyNotice, and each
 * role's <main> classes, copied from its layout (chat-phone-first.test.tsx fails if they drift).
 * Stand-ins: the server (fetch below answers every request and records it), each chat page's
 * server component (its intro copy is repeated here) and the teacher layout's demo guide and its
 * one-line note, whose markup is repeated here with the same data-demo-guide and data-demo-note
 * markers (chat-phone-first.test.tsx checks the note's words).
 *
 * Query: `role` (student, teacher, admin, coordinator), `path`, `demo` (student or instructor)
 * and `messages` (how many messages the open conversation already has).
 */
import { createRoot } from "react-dom/client";
import NavBar from "@/components/ui/NavBar";
import ChatWindow from "@/components/chat/ChatWindow";
import { ChatPageFrame } from "@/components/chat/ChatPageFrame";
import { DemoAccountProvider } from "@/components/demo/DemoAccountContext";
import { getStarterChips, type ChatRole } from "@/lib/chat/commands";

const params = new URLSearchParams(window.location.search);
const role = (params.get("role") ?? "student") as ChatRole;
const demo = params.get("demo");
const seeded = Number(params.get("messages") ?? "0");

/** Each role's <main>, exactly as its layout writes it. */
const STUDENT_MAIN = "app-main min-h-screen overflow-y-auto pb-28 pt-20 md:ml-[19rem] md:pb-10 md:pr-5 md:pt-5";
const STAFF_MAIN = "app-main min-h-screen overflow-y-auto overflow-x-hidden pb-24 pt-20 md:ml-[19rem] md:pb-10 md:pr-5 md:pt-5";

interface PageCopy {
  eyebrow: string;
  title: string;
  description: string;
  phoneNote?: string;
}

const PAGES: Record<ChatRole, PageCopy> = {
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
  admin: {
    eyebrow: "Sage for admins",
    title: "Review program health with Sage",
    description: "Check usage, explore outcomes, generate reports, and audit activity. Slash commands help — try /usage or /outcomes.",
  },
  coordinator: {
    eyebrow: "Sage for coordinators",
    title: "Ask Sage about the program",
    description: "Look up program rules, forms, and career facts, or see which students need attention. Sage cannot make changes from this account.",
    phoneNote: "Sage cannot make changes from this account.",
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

const history = Array.from({ length: seeded }, (_, i) => ({
  id: `m${i}`,
  role: i % 2 === 0 ? "user" : "assistant",
  content: i % 2 === 0 ? "What should I do next on my plan this week?" : "Start with the resume draft. Then book a mock interview for Thursday so you can practice.",
}));

let uploads = 0;
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  window.__requests.push(url);
  if (url.startsWith("/api/chat/conversations")) {
    return json({ conversations: seeded > 0 ? [{ id: "c1", title: "This week", active: true, updatedAt: "2026-12-01T10:00:00Z" }] : [] });
  }
  if (url.startsWith("/api/chat/history")) return json({ messages: history });
  if (url === "/api/chat/upload" && init?.body instanceof FormData) {
    const file = init.body.get("file");
    if (file instanceof File) return json({ data: { fileUploadId: `file-${++uploads}`, filename: file.name } });
  }
  if (url.startsWith("/api/notifications")) return json({ notifications: [], unreadCount: 0 });
  if (url.startsWith("/api/goals")) return json({ goals: [] });
  // Nothing should send; if something does, it fails rather than streams.
  if (url.startsWith("/api/chat/send")) return json({ error: "harness" }, 500);
  return json({}, 404);
};

createRoot(document.getElementById("root")!).render(
  <DemoAccountProvider value={demo === "student" ? "student" : demo === "instructor" ? "instructor" : null}>
    <NavBar studentName="Student" role={role} navPhase={3} orientationComplete />
    <main id="main-content" className={role === "student" ? STUDENT_MAIN : STAFF_MAIN}>
      {demo === "instructor" && (
        <aside data-demo-guide="" className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--ink-strong)]" aria-label="Demo guide">
          <p className="font-semibold">Instructor and administrator demo</p>
          <p>This is a shared demo with made-up students. Start with Students, open a record, then try Sage. Other visitors can see demo notes and chats. Use made-up details only.</p>
          <p className="mt-2">Program-wide changes and account passwords are locked. Sage handles one reply at a time, so a busy demo may take over a minute. Please wait for your reply before sending again.</p>
        </aside>
      )}
      {demo === "instructor" && (
        <p data-demo-note="" className="hidden px-4 pt-2 text-xs text-[var(--ink-muted)]">
          Demo: other visitors can see these chats. Use made-up details only. A reply can take over a minute, so send once and wait.
        </p>
      )}
      <ChatPageFrame {...PAGES[role]}>
        <ChatWindow role={role} />
      </ChatPageFrame>
    </main>
  </DemoAccountProvider>,
);
