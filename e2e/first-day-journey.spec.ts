import { createHash, randomBytes } from "node:crypto";
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";

import { hashPassword } from "../src/lib/auth";
import { generatePassword } from "../src/lib/password-policy";
import { SECURITY_QUESTIONS } from "../src/lib/security-questions";
import { SAGE_NOTICE_ACK_BUTTON } from "../src/lib/about-sage/notice";
import { TOUR_STOPS } from "../src/lib/tour-stops";
import { E2E_CLASS, E2E_TEACHER } from "./fixtures";
import { loginContext } from "./helpers/auth";
import { createPrisma } from "./helpers/db";

/**
 * E2E (readiness task T6): a student's first day, through every gate.
 *
 * An instructor creates a student with a temporary password. On the first
 * sign-in that student meets, in this order:
 *   1. the forced password change (src/proxy.ts holds a session whose token
 *      carries `mustChangePassword` on /change-password),
 *   2. the Sage notice (the student layout sends anyone without an
 *      acknowledgement of SAGE_NOTICE_VERSION to /sage-notice),
 *   3. the recovery questions (the same layout sends anyone with fewer than
 *      three answers to /recovery-setup),
 * and only then reaches the welcome tour (FS2), which ends at the first
 * orientation screen.
 *
 * FS10: until an instructor approves orientation, home and Sage are closed.
 * A deep link to either lands back on Orientation, and Help still works. The
 * walk then stands in for the orientation work itself (the orientation specs
 * cover those screens) by completing every required item in the database, an
 * instructor approves on the student's Progress tab, and the student's second
 * sign-in reaches home and Sage.
 * Every other spec seeds past these gates; this one seeds none of them. The
 * fixture student gets no ConsentRecord, no SecurityQuestionAnswer rows and
 * no welcome completion, so each gate must fire and the tour must appear.
 *
 * A second, shorter check opens Help, taps "Take the tour again" and closes
 * the replay with "Done", which returns to Help and writes nothing. Its URL
 * waits use page.waitForURL, not expect(page).toHaveURL: the pinned list is
 * the first-day path, and a replay is not part of it.
 *
 * src/lib/readiness/first-day-journey.test.ts reads this file and pins the
 * order of the URL expectations below and the absence of gate rows in the
 * fixture. Keep `atPath("…")` and `signIn(page, login, <password>)` in the
 * shape it reads.
 *
 * Sign-in budget: /api/auth/login allows 5 attempts per account per 15
 * minutes. This walk signs one fresh account in twice. A CI retry gets a
 * fresh account of its own, because beforeAll runs again in the new worker.
 */

const SESSION_COOKIE = "vq-session";
/** Logout revokes a token under this key (src/lib/session-revocation.ts). */
const REVOCATION_KEY_PREFIX = "session-revoked:";
const GATE_PATHS = ["/change-password", "/sage-notice", "/recovery-setup"] as const;
const NAV_TIMEOUT_MS = 30_000;

let prisma: PrismaClient | undefined;
let studentDbId: string | undefined;
const login = `e2e-first-day-${randomBytes(4).toString("hex")}`;
const temporaryPassword = generatePassword();
const newPassword = `${generatePassword()}-mine`;
const revokedTokenKeys: string[] = [];

/** Matches a URL whose path is exactly `pathname`, with any query string. */
function atPath(pathname: string): RegExp {
  const escaped = pathname.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return new RegExp(`^https?://[^/]+${escaped}(\\?.*)?$`);
}

/** Matches `text` literally. */
function literal(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

async function signIn(page: Page, account: string, password: string): Promise<void> {
  await page.goto("/");
  await page.getByLabel(/username or email/i).fill(account);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /sign in to see what to do today/i }).click();
}

/** A mutation proof counts only the expected missing gate and next page, never an infrastructure failure. */
function gateMismatch(page: Page, gate: string, cause: unknown): Error {
  return new Error(`FIRST_DAY_GATE_MISSING:${gate}:ACTUAL:${new URL(page.url()).pathname}`, { cause });
}

/** The key logout stored for this context's current session token, for afterAll to delete. */
async function rememberRevocationKey(context: BrowserContext): Promise<void> {
  const cookie = (await context.cookies()).find((candidate) => candidate.name === SESSION_COOKIE);
  if (!cookie) return;
  revokedTokenKeys.push(`${REVOCATION_KEY_PREFIX}${createHash("sha256").update(cookie.value).digest("hex")}`);
}

/**
 * Every path the main frame lands on from now on: each page load's final URL
 * and each client-side route change. It does not see the hops inside one HTTP
 * redirect chain; the final URL expectation covers where the walk ends.
 */
function recordPaths(page: Page): string[] {
  const visited: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname);
  });
  return visited;
}

async function createFirstDayStudent(client: PrismaClient): Promise<string> {
  const spokesClass = await client.spokesClass.findUnique({ where: { code: E2E_CLASS.code }, select: { id: true } });
  if (!spokesClass) throw new Error(`The e2e class ${E2E_CLASS.code} is missing. Run scripts/seed-e2e-users.ts first.`);

  // What an instructor's "create student" does: an active account with a
  // generated password the instructor knows, so the student must change it.
  const created = await client.student.create({
    data: {
      studentId: login,
      displayName: "E2E First Day Student",
      passwordHash: (await hashPassword(temporaryPassword)).hash,
      role: "student",
      isActive: true,
      mustChangePassword: true,
    },
    select: { id: true },
  });
  await client.studentClassEnrollment.create({ data: { classId: spokesClass.id, studentId: created.id } });
  return created.id;
}

async function deleteFirstDayStudent(client: PrismaClient, id: string | undefined): Promise<void> {
  if (id) {
    await client.consentRecord.deleteMany({ where: { studentId: id } });
    await client.securityQuestionAnswer.deleteMany({ where: { studentId: id } });
    await client.auditLog.deleteMany({ where: { OR: [{ actorId: id }, { targetId: id }] } });
  }
  if (revokedTokenKeys.length > 0) {
    await client.sageConfirmationUse.deleteMany({ where: { tokenHash: { in: revokedTokenKeys } } });
  }
  // Cascades remove the enrollment, Progression, ProgressionEvent, the
  // orientation approval and any other child row.
  await client.student.deleteMany({ where: { studentId: login } });
}

test.beforeAll(async () => {
  prisma = createPrisma();
  studentDbId = await createFirstDayStudent(prisma);
});

test.afterAll(async () => {
  if (!prisma) return;
  try {
    await deleteFirstDayStudent(prisma, studentDbId);
  } finally {
    await prisma.$disconnect();
  }
});

async function changeTemporaryPassword(page: Page): Promise<void> {
  const main = page.locator("#main-content");
  await expect(main.getByRole("heading", { name: "Choose a New Password" })).toBeVisible();
  await main.getByLabel("Password your instructor gave you", { exact: true }).fill(temporaryPassword);
  await main.getByLabel("New password", { exact: true }).fill(newPassword);
  await main.getByRole("button", { name: "Save new password" }).click();
  await expect(main.getByText("Your new password is saved.")).toBeVisible({ timeout: NAV_TIMEOUT_MS });
  await main.getByRole("button", { name: "Continue" }).click();
}

/** Taps Next once per stop after the first, waiting for each new count before the next tap. */
async function walkTourToLastStop(page: Page): Promise<void> {
  const main = page.locator("#main-content");
  const next = main.getByRole("button", { name: "Next", exact: true });
  for (let stop = 2; stop <= TOUR_STOPS.length; stop += 1) {
    await next.click();
    await expect(main.getByText(`Step ${stop} of ${TOUR_STOPS.length}`, { exact: true })).toBeVisible();
  }
}

async function answerRecoveryQuestions(page: Page): Promise<void> {
  const main = page.locator("#main-content");
  for (const [index, question] of SECURITY_QUESTIONS.entries()) {
    await main.getByLabel(literal(question.prompt)).fill(`first day answer ${index + 1}`);
  }
  await main.getByRole("button", { name: "Save and continue" }).click();
}

test("a new student passes the password, Sage notice and recovery gates, takes the tour to orientation, waits for an instructor's approval, then reaches home and chat", async ({ page, browser }) => {
  // A deliberately missing gate must reach the URL assertion's own failure,
  // rather than being interrupted by Playwright's default 30-second test limit.
  test.setTimeout(120_000);
  const main = page.locator("#main-content");

  await test.step("first sign-in is held on the password change", async () => {
    await signIn(page, login, temporaryPassword);
    await expect(page).toHaveURL(atPath("/change-password"), { timeout: NAV_TIMEOUT_MS }).catch((error) => { throw gateMismatch(page, "/change-password", error); });
    await changeTemporaryPassword(page);
  });

  await test.step("then the Sage notice", async () => {
    await expect(page).toHaveURL(atPath("/sage-notice"), { timeout: NAV_TIMEOUT_MS }).catch((error) => { throw gateMismatch(page, "/sage-notice", error); });
    await main.getByRole("button", { name: SAGE_NOTICE_ACK_BUTTON }).click();
  });

  await test.step("then the recovery questions", async () => {
    await expect(page).toHaveURL(atPath("/recovery-setup"), { timeout: NAV_TIMEOUT_MS }).catch((error) => { throw gateMismatch(page, "/recovery-setup", error); });
    await answerRecoveryQuestions(page);
  });

  await test.step("then the welcome tour, which ends at the first orientation screen", async () => {
    await expect(page).toHaveURL(atPath("/welcome"), { timeout: NAV_TIMEOUT_MS });
    const startOrientation = main.getByRole("button", { name: "Start orientation", exact: true });
    await expect(main.getByText(`Step 1 of ${TOUR_STOPS.length}`, { exact: true })).toBeVisible({ timeout: NAV_TIMEOUT_MS });
    await expect(main.getByRole("button", { name: "Skip the tour", exact: true })).toBeVisible();
    await walkTourToLastStop(page);
    await expect(startOrientation).toBeVisible();
    await expect(main.getByRole("button", { name: "Back", exact: true })).toBeVisible();
    await startOrientation.click();
    await expect(page).toHaveURL(atPath("/orientation"), { timeout: NAV_TIMEOUT_MS });
    await expect(main.getByRole("heading", { name: "Orientation", exact: true })).toBeVisible({ timeout: NAV_TIMEOUT_MS });
  });

  await test.step("FS10: until an instructor approves, home and Sage send the student back to Orientation", async () => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(atPath("/orientation"), { timeout: NAV_TIMEOUT_MS });
    await page.goto("/chat");
    await expect(page).toHaveURL(atPath("/orientation"), { timeout: NAV_TIMEOUT_MS });
    await expect(page.getByRole("link", { name: "Open Sage chat" })).toHaveCount(0);
    const refused = await page.request.get("/api/goals");
    expect(refused.status()).toBe(403);
    expect((await refused.json()).code).toBe("ORIENTATION_APPROVAL_REQUIRED");
  });

  await test.step("FS10: Help shows the crisis lines and no Advising or Sage link", async () => {
    await page.goto("/help");
    await expect(main.getByRole("heading", { name: "Need help right now?" })).toBeVisible({ timeout: NAV_TIMEOUT_MS });
    await expect(main.getByRole("link", { name: "Call 988" })).toHaveAttribute("href", "tel:988");
    await expect(main.locator('a[href="/appointments"]')).toHaveCount(0);
  });

  await test.step("Help offers the tour again, and Done returns to Help", async () => {
    await page.goto("/help");
    await main.getByRole("link", { name: /take the tour again/i }).click();
    await page.waitForURL(atPath("/welcome"), { timeout: NAV_TIMEOUT_MS });
    const done = main.getByRole("button", { name: "Done", exact: true });
    await expect(main.getByRole("button", { name: "Close the tour", exact: true })).toBeVisible({ timeout: NAV_TIMEOUT_MS });
    await walkTourToLastStop(page);
    await expect(done).toBeVisible();
    await expect(main.getByRole("button", { name: "Start orientation", exact: true })).toHaveCount(0);
    await done.click();
    await page.waitForURL(atPath("/help"), { timeout: NAV_TIMEOUT_MS });
  });

  await test.step("the gates wrote what they ask for", async () => {
    if (!prisma || !studentDbId) throw new Error("beforeAll did not create the student");
    const row = await prisma.student.findUniqueOrThrow({ where: { id: studentDbId }, select: { mustChangePassword: true } });
    expect(row.mustChangePassword).toBe(false);
    expect(await prisma.consentRecord.count({ where: { studentId: studentDbId, revokedAt: null } })).toBeGreaterThan(0);
    expect(await prisma.securityQuestionAnswer.count({ where: { studentId: studentDbId } })).toBe(SECURITY_QUESTIONS.length);
  });

  await test.step("sign out", async () => {
    await rememberRevocationKey(page.context());
    await page.getByRole("button", { name: "Log out" }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(atPath("/"), { timeout: NAV_TIMEOUT_MS });
  });

  await test.step("FS10: the student finishes orientation, and an instructor approves it on the Progress tab", async () => {
    if (!prisma || !studentDbId) throw new Error("beforeAll did not create the student");
    // Stands in for the orientation screens, which the orientation specs cover.
    const required = await prisma.orientationItem.findMany({ where: { required: true }, select: { id: true } });
    await prisma.orientationProgress.createMany({
      data: required.map((item) => ({ studentId: studentDbId!, itemId: item.id, completed: true, completedAt: new Date() })),
      skipDuplicates: true,
    });
    const teacher = await loginContext(browser, E2E_TEACHER);
    try {
      const staff = await teacher.newPage();
      await staff.goto(`/teacher/students/${studentDbId}#orientation-review`);
      await expect(staff.locator("#orientation-review")).toBeVisible({ timeout: NAV_TIMEOUT_MS });
      await staff.getByRole("button", { name: "Approve orientation", exact: true }).click();
      await staff.getByRole("alertdialog").getByRole("button", { name: "Approve orientation", exact: true }).click();
      await expect(staff.getByRole("heading", { name: "Orientation approved" })).toBeVisible({ timeout: NAV_TIMEOUT_MS });
    } finally {
      await teacher.close();
    }
    expect(await prisma.orientationApproval.count({ where: { studentId: studentDbId, source: "instructor" } })).toBe(1);
  });

  await test.step("the second sign-in, with the new password, meets no gate and reaches home and Sage", async () => {
    const visited = recordPaths(page);
    await signIn(page, login, newPassword);
    await expect(page).toHaveURL(atPath("/dashboard"), { timeout: NAV_TIMEOUT_MS });
    await expect(main.getByRole("heading", { name: "Your Dashboard" })).toBeVisible({ timeout: NAV_TIMEOUT_MS });
    expect(visited.filter((visitedPath) => GATE_PATHS.some((gate) => gate === visitedPath))).toEqual([]);
    await main.getByRole("link", { name: "Talk to Sage", exact: true }).click();
    await expect(page).toHaveURL(atPath("/chat"), { timeout: NAV_TIMEOUT_MS });
    // No message is sent: CI has no model.
    await expect(main.getByLabel("Message to Sage")).toBeVisible({ timeout: NAV_TIMEOUT_MS });
  });
});
