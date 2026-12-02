import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { describe, it } from "node:test";

/**
 * FS14: every scheduled or automatic message to a student has a decision about
 * the FS10 orientation lock, written down here.
 *
 * The rule: a message that sends the student to a closed page, or asks them to
 * do something the lock closes, is not sent to a student whose orientation is
 * not approved. A message a locked student needs is kept: orientation itself,
 * the approval, account and security messages, and a real meeting.
 *
 * This file pins three lists to the source tree, so a new sender fails here
 * until someone records its decision: the internal (cron) routes, the files
 * that call a message primitive, and the background job handlers. Each
 * "filtered" entry is also held to the filter it claims.
 */

type Decision =
  | "filtered: approved students only"
  | "filtered: only nudges that link to an open page"
  | "kept: a locked student needs it"
  | "kept: real meeting"
  | "kept: answered by text, about a real employer event"
  | "no student message"
  | "staff only"
  | "follows a person's action (not scheduled)"
  | "inherits the decision of what queued it";

interface Entry {
  decision: Decision;
  why: string;
  /** For a filtered sender: a string its source must contain. */
  proof?: string;
}

const INTERNAL_ROUTES: Readonly<Record<string, Entry>> = {
  "src/app/api/internal/alerts/sync/route.ts": {
    decision: "no student message",
    why: "the sweep syncs alerts with notify: false; nudges come from syncs that follow an action (advising-interventions.ts)",
  },
  "src/app/api/internal/appointments/reminders/route.ts": {
    decision: "kept: real meeting",
    why: "an email about a booked meeting; it carries no VisionQuest link",
  },
  "src/app/api/internal/coaching/daily/route.ts": {
    decision: "filtered: approved students only",
    why: "the daily prompt sends the student to Sage (/chat), closed while locked",
    proof: "orientationApprovedAt: { not: null }",
  },
  "src/app/api/internal/cron-health/route.ts": { decision: "no student message", why: "health check" },
  "src/app/api/internal/evidence-gap-detection/route.ts": { decision: "no student message", why: "writes staff alerts" },
  "src/app/api/internal/goal-stale-detection/route.ts": { decision: "no student message", why: "writes staff alerts" },
  "src/app/api/internal/jobs/browse-refresh/route.ts": { decision: "no student message", why: "refreshes job listings" },
  "src/app/api/internal/jobs/process/route.ts": {
    decision: "inherits the decision of what queued it",
    why: "runs queued jobs; each handler is decided below",
  },
  "src/app/api/internal/jobs/scrape/route.ts": { decision: "no student message", why: "scrapes job listings" },
  "src/app/api/internal/memory/consolidate/route.ts": { decision: "no student message", why: "consolidates Sage memory" },
  "src/app/api/internal/nudges/run/route.ts": {
    decision: "filtered: approved students only",
    why: "the weekly jobs text sends the student to the Career page; the other texts are decided in nudges/schedule.ts",
  },
  "src/app/api/internal/rag/backfill/route.ts": { decision: "no student message", why: "embeds documents" },
  "src/app/api/internal/sage/briefing/route.ts": {
    decision: "filtered: approved students only",
    why: "a briefing is a home panel from Sage, both closed while locked",
    proof: "orientationApprovedAt: { not: null }",
  },
  "src/app/api/internal/wagers/resolve/route.ts": { decision: "no student message", why: "resolves wagers; no message" },
};

/** Every non-test file that calls a message primitive. The primitives' own modules are left out. */
const SENDERS: Readonly<Record<string, Entry>> = {
  "src/app/api/auth/forgot-password/route.ts": { decision: "kept: a locked student needs it", why: "account recovery" },
  "src/app/api/internal/coaching/daily/route.ts": {
    decision: "filtered: approved students only",
    why: "see the internal routes",
    proof: "orientationApprovedAt: { not: null }",
  },
  "src/app/api/goal-resource-links/route.ts": { decision: "follows a person's action (not scheduled)", why: "staff assign a resource" },
  "src/app/api/teacher/students/[id]/tasks/route.ts": { decision: "follows a person's action (not scheduled)", why: "staff assign a task" },
  "src/app/api/teacher/students/[id]/appointments/route.ts": { decision: "follows a person's action (not scheduled)", why: "staff book a meeting" },
  "src/app/api/teacher/students/[id]/orientation-approval/route.ts": {
    decision: "kept: a locked student needs it",
    why: "the approval notification itself",
  },
  "src/lib/advising-interventions.ts": {
    decision: "filtered: only nudges that link to an open page",
    why: "after a student's or teacher's action; goal and home nudges link to closed pages, orientation nudges to /orientation",
    proof: "orientationApproved || OPEN_STUDENT_PAGES.includes(studentInterventionHref(spec.type))",
  },
  "src/lib/advising-appointments.ts": { decision: "kept: real meeting", why: "confirmation and reminder emails; no app link" },
  "src/lib/notification-channel-delivery.ts": {
    decision: "inherits the decision of what queued it",
    why: "delivers the email and text legs of sendMultiChannelNotification (daily coaching)",
  },
  "src/lib/jobs-registry.ts": { decision: "inherits the decision of what queued it", why: "the send_email handler delivers queued mail" },
  "src/lib/staff-invite-email.ts": { decision: "staff only", why: "staff invitations" },
  "src/lib/connect/connections.ts": { decision: "follows a person's action (not scheduled)", why: "staff and employer actions on a connection" },
  "src/lib/connect/employer-actions.ts": { decision: "follows a person's action (not scheduled)", why: "an employer's answer on their page" },
  "src/lib/nudges/schedule.ts": {
    decision: "filtered: approved students only",
    why: "the weekly jobs text (Career page) is filtered; the interview, retention and heard-back texts are answered by text and kept",
    proof: 'student: { role: "student", isActive: true, orientationApprovedAt: { not: null } }',
  },
  "src/lib/nudges/phone-verification.ts": { decision: "kept: a locked student needs it", why: "a code the student asked for in Settings" },
  "src/lib/nudges/replies.ts": {
    decision: "kept: answered by text, about a real employer event",
    why: "the acknowledgement of a student's own reply to an interview text",
  },
  "src/lib/sage/crisis-detection.ts": { decision: "staff only", why: "crisis alerts go to instructors" },
};

const JOB_HANDLERS: Readonly<Record<string, Entry>> = {
  chat_post_response: { decision: "no student message", why: "background extraction after a chat turn" },
  send_email: { decision: "inherits the decision of what queued it", why: "delivers queued mail" },
  notification_channel_delivery: { decision: "inherits the decision of what queued it", why: "daily coaching's email and text legs" },
  sync_student_alerts: {
    decision: "filtered: only nudges that link to an open page",
    why: "runs syncStudentAlerts, whose nudges are filtered in advising-interventions.ts",
  },
  snapshot_grant_kpis: { decision: "no student message", why: "report snapshot" },
  scrape_jobs: { decision: "no student message", why: "job listings" },
  wager_diagnosis: { decision: "no student message", why: "diagnoses a wager" },
  sage_briefing: {
    decision: "filtered: approved students only",
    why: "runDailyBriefing returns for a locked student",
  },
};

/** The calls that put a message in front of a person. */
const PRIMITIVE_CALL = /\b(?:sendNotification|sendNotificationWithCooldown|sendMultiChannelNotification|sendPolicySms|sendSms|sendEmail)\s*\(/u;
/** The modules that define those primitives (their internal calls are not senders). */
const PRIMITIVE_MODULES = new Set(["src/lib/notifications.ts", "src/lib/email.ts", "src/lib/sms.ts", "src/lib/nudges/sms-policy.ts"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "node_modules" || entry.startsWith(".")) return [];
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return files(path);
    return [".ts", ".tsx"].includes(extname(entry)) && !/\.test(-support)?\.tsx?$/u.test(entry) ? [path] : [];
  });
}

const rel = (path: string) => relative(process.cwd(), path);
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function holdsProof(entries: Readonly<Record<string, Entry>>): string[] {
  return Object.entries(entries)
    .filter(([file, entry]) => entry.proof && !read(file).includes(entry.proof))
    .map(([file]) => file);
}

describe("FS14: every scheduled or automatic student message has a lock decision", () => {
  it("lists every internal (cron) route", () => {
    const found = files(join(process.cwd(), "src/app/api/internal"))
      .map(rel)
      .filter((file) => file.endsWith("/route.ts"))
      .sort();
    assert.deepEqual(found, Object.keys(INTERNAL_ROUTES).sort(), "decide the new route in INTERNAL_ROUTES");
  });

  it("lists every file that calls a message primitive", () => {
    const found = files(join(process.cwd(), "src"))
      .map(rel)
      .filter((file) => !PRIMITIVE_MODULES.has(file) && PRIMITIVE_CALL.test(read(file)))
      .sort();
    assert.deepEqual(found, Object.keys(SENDERS).sort(), "decide the new sender in SENDERS");
  });

  it("lists every background job handler", () => {
    const registered = [...read("src/lib/jobs-registry.ts").matchAll(/registerJobHandler\("([^"]+)"/gu)].map((m) => m[1]).sort();
    assert.deepEqual(registered, Object.keys(JOB_HANDLERS).sort(), "decide the new job in JOB_HANDLERS");
  });

  it("holds every filtered sender to the filter it claims", () => {
    assert.deepEqual(holdsProof(INTERNAL_ROUTES), []);
    assert.deepEqual(holdsProof(SENDERS), []);
  });

  it("keeps the briefing job's own guard", () => {
    assert.match(read("src/lib/sage/briefing.ts"), /if \(!student\.orientationApprovedAt\) return;/u);
  });

  it("gives every decision a reason", () => {
    for (const entry of [...Object.values(INTERNAL_ROUTES), ...Object.values(SENDERS), ...Object.values(JOB_HANDLERS)]) {
      assert.ok(entry.why.trim().length > 0);
    }
  });
});
