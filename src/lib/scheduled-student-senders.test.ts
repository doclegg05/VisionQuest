import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";
import { studentInterventionHref } from "./intervention-notifications";
import { OPEN_STUDENT_PAGES } from "./orientation-gate";

/**
 * FS14: every scheduled or automatic message to a student has a decision about
 * the FS10 orientation lock, written down here.
 *
 * The rule: a message that sends the student to a closed page, or asks them to
 * do something the lock closes, is not sent to a student whose orientation is
 * not approved. A message a locked student needs is kept: orientation itself,
 * the approval, account and security messages, and a real meeting.
 *
 * This file pins these to the source tree, so a new sender fails here until
 * someone records its decision:
 *   - the internal (cron) routes, and every one a pg_cron job in the
 *     migrations calls;
 *   - the files that call a message primitive;
 *   - the background job handlers;
 *   - every student nudge type and the page it links to;
 *   - every text the nudge schedule sends (by the builder that writes its
 *     body) and every template key it uses.
 * Each filtered entry is held to the code that does the filtering, read with
 * comments stripped, so a comment cannot stand in for the filter.
 *
 * What it still cannot see: a send reached through a helper under another
 * name (a new wrapper around sendNotification in a file this walk does not
 * list as a sender is caught; a new call to an existing listed helper from a
 * new place is not), a message whose body is built without one of the pinned
 * builders, and a link written into a notification's title or body text.
 */

type Decision =
  | "filtered: approved students only"
  | "mixed: weekly text filtered, interview text worded for the lock, the rest kept"
  | "filtered: only nudges that link to an open page"
  | "kept: a locked student needs it"
  | "kept: real meeting"
  | "kept: answered by text, about a real employer event"
  | "no student message"
  | "staff only"
  | "follows a person's action (not scheduled)"
  | "inherits the decision of what queued it";

interface Proof {
  /** The file that does the filtering; the entry's own file when left out. */
  file?: string;
  /** Code that must appear in that file, comments stripped, whitespace ignored. */
  code: string;
}

interface Entry {
  decision: Decision;
  why: string;
  /** For a filtered sender: the code that does the filtering. */
  proof?: Proof;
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
    proof: { code: "orientationApprovedAt: { not: null }" },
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
    decision: "mixed: weekly text filtered, interview text worded for the lock, the rest kept",
    why: "runs nudges/schedule.ts; see NUDGE_TEXTS for each text's decision",
    proof: {
      file: "src/lib/nudges/schedule.ts",
      code: 'student: { role: "student", isActive: true, orientationApprovedAt: { not: null } }',
    },
  },
  "src/app/api/internal/rag/backfill/route.ts": { decision: "no student message", why: "embeds documents" },
  "src/app/api/internal/sage/briefing/route.ts": {
    decision: "filtered: approved students only",
    why: "a briefing is a home panel from Sage, both closed while locked",
    proof: { code: "orientationApprovedAt: { not: null }" },
  },
  "src/app/api/internal/wagers/resolve/route.ts": { decision: "no student message", why: "resolves wagers; no message" },
};

/** Every non-test file that calls a message primitive. The primitives' own modules are left out. */
const SENDERS: Readonly<Record<string, Entry>> = {
  "src/app/api/auth/forgot-password/route.ts": { decision: "kept: a locked student needs it", why: "account recovery" },
  "src/app/api/internal/coaching/daily/route.ts": {
    decision: "filtered: approved students only",
    why: "see the internal routes",
    proof: { code: "orientationApprovedAt: { not: null }" },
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
    proof: { code: "orientationApproved || OPEN_STUDENT_PAGES.includes(studentInterventionHref(spec.type))" },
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
    decision: "mixed: weekly text filtered, interview text worded for the lock, the rest kept",
    why: "see NUDGE_TEXTS",
    proof: { code: 'student: { role: "student", isActive: true, orientationApprovedAt: { not: null } }' },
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

/**
 * Every student nudge type the alert sync can send, the page it links to, and
 * whether a locked student is sent it (only when the link is an open page).
 */
const INTERVENTION_LINKS: Readonly<Record<string, string>> = {
  "nudge.orientation_missing": "/orientation",
  "nudge.orientation_revision": "/orientation",
  "nudge.orientation_checklist": "/orientation",
  "nudge.orientation_review": "/orientation",
  "nudge.goal_stale": "/goals",
  "nudge.goal_platform_stale": "/goals",
  "nudge.goal_due_soon": "/goals",
};

/** Every text the nudge schedule sends, by the builder that writes its body. */
const NUDGE_TEXTS: Readonly<Record<string, Entry>> = {
  buildWeeklyJobsSms: {
    decision: "filtered: approved students only",
    why: "\"Reply Y to see them on your Career page\"; the Career page is closed while locked",
  },
  buildInterviewConfirmSms: {
    decision: "kept: real meeting",
    why: "names the Appointments page only for an approved student; a locked one is told to ask their teacher",
    proof: { file: "src/lib/nudges/sms-policy-shared.ts", code: "input.place && input.studentApproved === true" },
  },
  buildRetentionSms: { decision: "kept: answered by text, about a real employer event", why: "links nowhere" },
  buildHeardBackSms: { decision: "kept: answered by text, about a real employer event", why: "links nowhere" },
  buildInterviewDeclineAckSms: { decision: "kept: answered by text, about a real employer event", why: "links nowhere" },
};

/** Every template key the nudge schedule uses: the key helpers and the literal keys. */
const TEMPLATE_KEYS: Readonly<Record<string, Decision>> = {
  interviewTemplateKey: "kept: real meeting",
  buildRetentionTemplateKey: "kept: answered by text, about a real employer event",
  heardBackTemplateKey: "kept: answered by text, about a real employer event",
  interviewDeclineAckTemplateKey: "kept: answered by text, about a real employer event",
  weekly_jobs: "filtered: approved students only",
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

/** Source with comments removed and all whitespace dropped, so a comment cannot stand in for code. */
function codeOnly(source: string): string {
  const sf = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  return ts.createPrinter({ removeComments: true }).printFile(sf).replace(/\s+/gu, "");
}

function holdsProof(entries: Readonly<Record<string, Entry>>): string[] {
  return Object.entries(entries)
    .filter(([file, entry]) => {
      if (!entry.proof) return false;
      const target = entry.proof.file ?? file;
      return !codeOnly(read(target)).includes(entry.proof.code.replace(/\s+/gu, ""));
    })
    .map(([file]) => file);
}

/** Every `body:` property in an object literal whose value calls a function: that function's name. */
function bodyBuilders(file: string): string[] {
  const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "body" &&
      ts.isCallExpression(node.initializer) &&
      ts.isIdentifier(node.initializer.expression)
    ) {
      names.push(node.initializer.expression.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return names;
}

/**
 * Every /api/ route the migrations' SQL calls, comments stripped. Any /api/
 * URL, not only /api/internal: a pg_cron job calling a route outside
 * /api/internal is a scheduled sender too, and the route walk above would
 * not see it.
 */
function cronRoutes(): string[] {
  const dir = join(process.cwd(), "prisma/migrations");
  const found = new Set<string>();
  for (const folder of readdirSync(dir)) {
    const path = join(dir, folder, "migration.sql");
    // A folder with no migration.sql (the lock file sits beside them) calls nothing.
    if (!existsSync(path)) continue;
    const sql = readFileSync(path, "utf8").replace(/--[^\n]*/gu, "").replace(/\/\*[\s\S]*?\*\//gu, "");
    for (const match of sql.matchAll(/\/api\/[a-z0-9/_-]+/gu)) found.add(match[0].replace(/\/$/u, ""));
  }
  return [...found].sort();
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

  it("keeps the briefing job's own guard, in code", () => {
    assert.ok(codeOnly(read("src/lib/sage/briefing.ts")).includes("if(!student.orientationApprovedAt){"));
  });

  it("lists every route a pg_cron job in the migrations calls", () => {
    const listed = new Set(Object.keys(INTERNAL_ROUTES).map((file) => file.replace(/^src\/app/u, "").replace(/\/route\.ts$/u, "")));
    const unlisted = cronRoutes().filter((route) => !listed.has(route));
    assert.deepEqual(unlisted, [], "a route a pg_cron job calls is not on INTERNAL_ROUTES; list it with its decision");
  });

  it("pins every student nudge type and the page it links to", () => {
    const source = read("src/lib/intervention-notifications.ts");
    const types = [...new Set([...source.matchAll(/type:\s*"(nudge\.[a-z_]+)"/gu)].map((m) => m[1]))].sort();
    assert.deepEqual(types, Object.keys(INTERVENTION_LINKS).sort(), "decide the new nudge type in INTERVENTION_LINKS");
    for (const [type, href] of Object.entries(INTERVENTION_LINKS)) {
      assert.equal(studentInterventionHref(type), href, type);
    }
    // A new type that falls through to the default link fails above; this
    // pins what the default is, so a change to it is a decision too.
    assert.equal(studentInterventionHref("nudge.something_new"), "/dashboard");
    assert.equal(OPEN_STUDENT_PAGES.includes("/dashboard"), false, "the default link is closed while locked");
  });

  it("pins every text the nudge schedule sends, by its body builder", () => {
    const used = [...new Set([...bodyBuilders("src/lib/nudges/schedule-shared.ts"), ...bodyBuilders("src/lib/nudges/replies.ts")])].sort();
    assert.deepEqual(used, Object.keys(NUDGE_TEXTS).sort(), "decide the new text in NUDGE_TEXTS");
    assert.deepEqual(holdsProof(NUDGE_TEXTS), []);
  });

  it("pins every template key the nudge schedule uses", () => {
    const shared = read("src/lib/nudges/schedule-shared.ts");
    const helpers = [...shared.matchAll(/export function ([a-zA-Z]*TemplateKey)\(/gu)].map((m) => m[1]);
    const literals = [...shared.matchAll(/templateKey:\s*"([a-z_]+)"/gu)].map((m) => m[1]);
    assert.deepEqual([...helpers, ...literals].sort(), Object.keys(TEMPLATE_KEYS).sort(), "decide the new key in TEMPLATE_KEYS");
  });

  it("finds the comment-stripped proof only in code", () => {
    assert.equal(codeOnly("// orientationApprovedAt: { not: null }\nconst x = 1;").includes("orientationApprovedAt"), false);
    assert.equal(codeOnly("const w = { orientationApprovedAt: { not: null } };").includes("orientationApprovedAt:{not:null}"), true);
  });

  it("gives every decision a reason", () => {
    for (const entry of [...Object.values(INTERNAL_ROUTES), ...Object.values(SENDERS), ...Object.values(JOB_HANDLERS)]) {
      assert.ok(entry.why.trim().length > 0);
    }
  });
});
