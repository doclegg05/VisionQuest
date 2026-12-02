#!/usr/bin/env node

/**
 * E2E fixture seed — the browser-level test users behind
 * e2e/a11y-authenticated.spec.ts, e2e/student-journey.spec.ts, and
 * e2e/teacher-loop.spec.ts.
 *
 * Idempotent upserts on marker logins/emails (e2e-* / *@test.local), so
 * re-runs are safe on a shared database. Everything it creates is removable
 * with `--clean`.
 *
 * What it seeds:
 *   - one test teacher (role "teacher")
 *   - one "established" test student: enrolled in a marker class, two
 *     orientation progress rows (one complete, one pending teacher
 *     verification — the Progress-tab verify surface), one confirmed goal
 *   - one "day-1" journey student: enrolled, but with NO goals,
 *     conversations, progression, orientation progress or orientation
 *     approval, so /welcome renders and the FS10 lock applies
 *   - FS10: the established student's orientation approval (source "seed")
 *     and milestone, so it reaches every page
 *   - on an OrientationItem table with fewer than two items (hermetic CI
 *     Postgres), two marker items for the established student's progress
 *     pair; on a populated database the real items are used
 *
 * A `.ts` entry run via tsx (like scripts/seed-progression-edges.ts): a
 * `.mjs` entry importing named exports from `.ts` modules fails to link
 * under the repo's tsx/Node loader combination (see the #145 fix note in
 * seed-progression-edges.ts). Being `.ts` lets this script use the REAL
 * `hashPassword` from src/lib/auth.ts instead of duplicating scrypt params.
 *
 * Usage:
 *   DATABASE_URL="..." npx tsx scripts/seed-e2e-users.ts
 *   DATABASE_URL="..." npx tsx scripts/seed-e2e-users.ts --clean
 *   DATABASE_URL="..." npx tsx scripts/seed-e2e-users.ts --allow-remote
 *
 * W4: this seed creates accounts with passwords hard-coded in this repo
 * (e2e/fixtures.ts), so it refuses to run against anything that doesn't
 * look local or CI-scoped — see src/lib/e2e-seed-guard.ts. Pass
 * --allow-remote to override (prints a loud warning naming the host).
 */

import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import {
  E2E_CLASS,
  E2E_JOURNEY_STUDENT,
  E2E_STUDENT,
  E2E_TEACHER,
  E2E_WAITING_STUDENT,
} from "../e2e/fixtures";
import { resetStudentToDayOne } from "../e2e/helpers/db";
import { acknowledgeSageNoticeForFixture } from "../src/lib/about-sage/notice-fixture";
import {
  approveOrientationForFixture,
  removeOrientationApprovalForFixture,
} from "../src/lib/orientation-approval-fixture";
import { assertSafeE2eSeedTarget } from "../src/lib/e2e-seed-guard";

// Already-set process env always wins over .env.local — @next/env never
// overrides existing variables, so CI / inline DATABASE_URL overrides work.
loadEnvConfig(process.cwd(), true);

/** Marker prefix on orientation items this script may create. */
const MARKER_ITEM_PREFIX = "E2E ";

/**
 * Markers created only when the database has fewer than the two orientation
 * items the established student's progress pair needs (i.e. the hermetic CI
 * Postgres):
 *   - the first keyword-maps to the Ready-to-Work attendance-verification
 *     form (downloadable, unsigned), and carries the completed row;
 *   - the second maps to no form → an instructor-led honor-system item,
 *     which is what the pending-verification fixture row belongs on.
 */
const MARKER_ITEMS = [
  {
    label: "E2E Review Ready to Work Attendance Verification",
    description: "E2E fixture — review the attendance verification form.",
  },
  {
    label: "E2E Program Handbook Review",
    description: "E2E fixture — instructor-led honor-system step.",
  },
] as const;

/**
 * The states the teacher and student specs rely on, checked after seeding so a
 * drifted seed fails here, with a reason, not as a puzzling spec failure.
 *   established: approved, no orientation item left undone, and a confirmed
 *     big goal with no pathway (its deliberate queue signal);
 *   waiting: not approved, and at least one item waiting on the teacher.
 */
async function assertFixtureStates(
  prisma: PrismaClient,
  ids: { established: string; waiting: string },
): Promise<void> {
  const problems: string[] = [];
  if (!(await prisma.orientationApproval.findUnique({ where: { studentId: ids.established } }))) {
    problems.push("the established student is not approved");
  }
  if ((await prisma.orientationProgress.count({ where: { studentId: ids.established, completed: false } })) > 0) {
    problems.push("the established student has an orientation item not complete");
  }
  const unmatchedGoal = await prisma.goal.count({
    where: { studentId: ids.established, level: "bhag", status: "confirmed", pathwayId: null },
  });
  if (unmatchedGoal === 0) problems.push("the established student has no confirmed big goal without a pathway");
  if (await prisma.orientationApproval.findUnique({ where: { studentId: ids.waiting } })) {
    problems.push("the waiting student is approved");
  }
  const pending = await prisma.orientationProgress.count({
    where: { studentId: ids.waiting, completed: false, verificationStatus: "pending" },
  });
  if (pending === 0) problems.push("the waiting student has no step waiting on the teacher");
  if (problems.length > 0) throw new Error(`E2E fixtures are not in the states the specs need: ${problems.join("; ")}`);
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is not set — pass it inline or provide .env.local.",
    );
  }

  const allowRemote = process.argv.includes("--allow-remote");
  // Refuses a non-local, non-CI target BEFORE any connection is opened —
  // see src/lib/e2e-seed-guard.ts for why (git-committed credentials).
  assertSafeE2eSeedTarget(databaseUrl, { allowRemote });

  // Real auth helpers (scrypt) — imported lazily so env is loaded before
  // src/lib/db.ts (a transitive import of auth.ts) initializes.
  const { hashPassword } = await import("../src/lib/auth");
  const { hashSecurityAnswers } = await import("../src/lib/security-question-auth");

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const clean = process.argv.includes("--clean");

  try {
    if (clean) {
      // Connections FIRST, and not because of the student's own row.
      //
      // `Connection.studentId` cascades, so a student's own connections would
      // go with them. `Connection.proposedById` does NOT — it is RESTRICT,
      // because a disclosure record has to outlive every party to it. A
      // self-proposed connection (the Sage path writes proposedById =
      // studentId) therefore points at the same Student row through both, and
      // Postgres enforces the RESTRICT regardless of the CASCADE: the delete
      // below fails outright rather than cascading.
      //
      // Deleting them here is safe in a way it would not be in production —
      // these are marker fixtures on a hermetic or explicitly local database,
      // which this script refuses to run against anything else.
      const fixtureLogins = [
        E2E_TEACHER.login,
        E2E_STUDENT.login,
        E2E_JOURNEY_STUDENT.login,
        E2E_WAITING_STUDENT.login,
      ];
      const fixtureStudents = await prisma.student.findMany({
        where: { studentId: { in: fixtureLogins } },
        select: { id: true },
      });
      const fixtureIds = fixtureStudents.map((row) => row.id);
      if (fixtureIds.length > 0) {
        // FS10: an approver cannot be deleted while an approval names them,
        // so the fixtures' approvals go before the accounts.
        await prisma.orientationApproval.deleteMany({
          where: { OR: [{ studentId: { in: fixtureIds } }, { approvedById: { in: fixtureIds } }] },
        });
        await prisma.connection.deleteMany({
          where: {
            OR: [
              { studentId: { in: fixtureIds } },
              { proposedById: { in: fixtureIds } },
              { sentById: { in: fixtureIds } },
            ],
          },
        });
      }

      // Student cascades wipe goals/progress/enrollments/alerts.
      const students = await prisma.student.deleteMany({
        where: { studentId: { in: fixtureLogins } },
      });
      const classes = await prisma.spokesClass.deleteMany({
        where: { code: E2E_CLASS.code },
      });
      const items = await prisma.orientationItem.deleteMany({
        where: { label: { startsWith: MARKER_ITEM_PREFIX } },
      });
      console.log(
        `Cleaned e2e fixtures: ${students.count} users, ${classes.count} classes, ${items.count} marker orientation items.`,
      );
      return;
    }

    // ── Users ────────────────────────────────────────────────────────────
    const teacher = await prisma.student.upsert({
      where: { studentId: E2E_TEACHER.login },
      update: {
        email: E2E_TEACHER.email,
        displayName: E2E_TEACHER.displayName,
        passwordHash: (await hashPassword(E2E_TEACHER.password)).hash,
        role: "teacher",
        isActive: true,
      },
      create: {
        studentId: E2E_TEACHER.login,
        email: E2E_TEACHER.email,
        displayName: E2E_TEACHER.displayName,
        passwordHash: (await hashPassword(E2E_TEACHER.password)).hash,
        role: "teacher",
      },
    });

    const student = await prisma.student.upsert({
      where: { studentId: E2E_STUDENT.login },
      update: {
        email: E2E_STUDENT.email,
        displayName: E2E_STUDENT.displayName,
        passwordHash: (await hashPassword(E2E_STUDENT.password)).hash,
        role: "student",
        isActive: true,
        // A long-lived database where staff once reset this account would
        // otherwise keep it held to the change-password screen (readiness A3).
        mustChangePassword: false,
      },
      create: {
        studentId: E2E_STUDENT.login,
        email: E2E_STUDENT.email,
        displayName: E2E_STUDENT.displayName,
        passwordHash: (await hashPassword(E2E_STUDENT.password)).hash,
      },
    });

    const journeyStudent = await prisma.student.upsert({
      where: { studentId: E2E_JOURNEY_STUDENT.login },
      update: {
        email: E2E_JOURNEY_STUDENT.email,
        displayName: E2E_JOURNEY_STUDENT.displayName,
        passwordHash: (await hashPassword(E2E_JOURNEY_STUDENT.password)).hash,
        role: "student",
        isActive: true,
        // A long-lived database where staff once reset this account would
        // otherwise keep it held to the change-password screen (readiness A3).
        mustChangePassword: false,
      },
      create: {
        studentId: E2E_JOURNEY_STUDENT.login,
        email: E2E_JOURNEY_STUDENT.email,
        displayName: E2E_JOURNEY_STUDENT.displayName,
        passwordHash: (await hashPassword(E2E_JOURNEY_STUDENT.password)).hash,
      },
    });

    const waitingStudent = await prisma.student.upsert({
      where: { studentId: E2E_WAITING_STUDENT.login },
      update: {
        email: E2E_WAITING_STUDENT.email,
        displayName: E2E_WAITING_STUDENT.displayName,
        passwordHash: (await hashPassword(E2E_WAITING_STUDENT.password)).hash,
        role: "student",
        isActive: true,
        mustChangePassword: false,
      },
      create: {
        studentId: E2E_WAITING_STUDENT.login,
        email: E2E_WAITING_STUDENT.email,
        displayName: E2E_WAITING_STUDENT.displayName,
        passwordHash: (await hashPassword(E2E_WAITING_STUDENT.password)).hash,
      },
    });

    // ── Recovery questions ───────────────────────────────────────────────
    // The (student) layout forces /recovery-setup before ANY student page
    // when the 3-question recovery set is missing, so seeded users need a
    // configured set or every authenticated spec bounces there. Hashed with
    // the real helper (scrypt over the normalized answer).
    const recoveryAnswers = await hashSecurityAnswers({
      birth_city: "Testville",
      elementary_school: "Test Elementary",
      favorite_teacher: "Testy",
    });
    for (const user of [teacher, student, journeyStudent, waitingStudent]) {
      for (const answer of recoveryAnswers) {
        await prisma.securityQuestionAnswer.upsert({
          where: {
            studentId_questionKey: {
              studentId: user.id,
              questionKey: answer.questionKey,
            },
          },
          update: { answerHash: answer.answerHash },
          create: {
            studentId: user.id,
            questionKey: answer.questionKey,
            answerHash: answer.answerHash,
          },
        });
      }
    }

    // The student layout sends a student to /sage-notice until the current
    // notice is acknowledged. Staff never see that gate.
    for (const user of [student, journeyStudent, waitingStudent]) {
      await acknowledgeSageNoticeForFixture(prisma, user.id);
    }

    // ── Class + instructor + enrollments ─────────────────────────────────
    const spokesClass = await prisma.spokesClass.upsert({
      where: { code: E2E_CLASS.code },
      update: { name: E2E_CLASS.name, status: "active", archivedAt: null },
      create: {
        code: E2E_CLASS.code,
        name: E2E_CLASS.name,
        description: "E2E fixture class — safe to delete via seed-e2e-users.ts --clean.",
        createdById: teacher.id,
      },
    });

    await prisma.spokesClassInstructor.upsert({
      where: {
        classId_instructorId: { classId: spokesClass.id, instructorId: teacher.id },
      },
      update: {},
      create: { classId: spokesClass.id, instructorId: teacher.id },
    });

    for (const enrollee of [student, journeyStudent, waitingStudent]) {
      await prisma.studentClassEnrollment.upsert({
        where: {
          classId_studentId: { classId: spokesClass.id, studentId: enrollee.id },
        },
        update: { status: "active", archivedAt: null, archiveReason: null },
        create: { classId: spokesClass.id, studentId: enrollee.id },
      });
    }

    // ── Orientation items ────────────────────────────────────────────────
    // The waiting student needs >= 2 items: every one complete but one, which
    // waits on the teacher's check.
    let items = await prisma.orientationItem.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, label: true },
    });

    if (items.length < 2) {
      let sortOrder = 9001;
      for (const marker of MARKER_ITEMS) {
        const exists = items.some((item) => item.label === marker.label);
        if (!exists) {
          await prisma.orientationItem.create({
            data: { ...marker, required: true, sortOrder: sortOrder },
          });
        }
        sortOrder += 1;
      }
      items = await prisma.orientationItem.findMany({
        orderBy: { sortOrder: "asc" },
        select: { id: true, label: true },
      });
    }

    if (items.length < 2) {
      throw new Error(
        "Could not establish two orientation items: the waiting student needs one done and one waiting on a check.",
      );
    }

    // ── Established student: every item complete, plus a confirmed goal ──
    // FS10: approved below, so every item is complete first. An approval with
    // a step still waiting on the teacher is a state the app refuses to make.
    const secondItem = items[1];
    const now = new Date();
    const done = { completed: true, completedAt: now, verificationStatus: null, verifiedBy: null, verifiedAt: null };
    for (const item of items) {
      await prisma.orientationProgress.upsert({
        where: { studentId_itemId: { studentId: student.id, itemId: item.id } },
        update: done,
        create: { studentId: student.id, itemId: item.id, completed: true, completedAt: now },
      });
    }

    // ── Waiting student: one step waiting on the teacher's check ─────────
    // Every other item complete; the second sent for checking. That renders
    // the "Student says done" surface on the teacher's Progress tab
    // (#orientation-review), and the student stays locked until approval.
    for (const item of items) {
      const waiting = item.id === secondItem.id;
      await prisma.orientationProgress.upsert({
        where: { studentId_itemId: { studentId: waitingStudent.id, itemId: item.id } },
        update: waiting
          ? { completed: false, completedAt: null, verificationStatus: "pending", verifiedBy: null, verifiedAt: null }
          : done,
        create: waiting
          ? { studentId: waitingStudent.id, itemId: item.id, completed: false, verificationStatus: "pending" }
          : { studentId: waitingStudent.id, itemId: item.id, completed: true, completedAt: now },
      });
    }
    await removeOrientationApprovalForFixture(prisma, waitingStudent.id);

    // Goal has no natural unique key — find-by-marker-content, else create.
    const goalContent = "E2E: Land a stable IT support job";
    const existingGoal = await prisma.goal.findFirst({
      where: { studentId: student.id, content: goalContent },
      select: { id: true },
    });
    if (existingGoal) {
      await prisma.goal.update({
        where: { id: existingGoal.id },
        // No pathway, on purpose: the unmatched goal keeps this student in the queue.
        data: { status: "confirmed", confirmedAt: now, confirmedBy: teacher.id, pathwayId: null },
      });
    } else {
      await prisma.goal.create({
        data: {
          studentId: student.id,
          level: "bhag",
          content: goalContent,
          status: "confirmed",
          confirmedAt: now,
          confirmedBy: teacher.id,
        },
      });
    }

    // ── FS10: the established student is approved ─────────────────────────
    // Every closed page and API route refuses a student whose orientation an
    // instructor has not approved. The established student stands for one who
    // has been in the program a while, so it is approved, with the milestone.
    // One transaction: the approval and the milestone land together or not at all.
    await prisma.$transaction((tx) => approveOrientationForFixture(tx, student.id, "seed"));
    await assertFixtureStates(prisma, { established: student.id, waiting: waitingStudent.id });

    // ── Journey student: reset to true day-1 state ───────────────────────
    // The dashboard sends a student to the welcome tour only while they have
    // no goals, conversations or orientation progress (shouldEnterWelcome).
    // FS10: and with no orientation approval, so the day-one specs meet the
    // lock; the reset also ends the student's sessions.
    await resetStudentToDayOne(prisma, journeyStudent.id);

    // ── Login rate limits ────────────────────────────────────────────────
    // /api/auth/login allows 30 failed sign-ins per address and 5 per account
    // per 15 min, and a sign-in that works gives its units back. Failed
    // sign-ins left by earlier local suite runs from one machine would still
    // trip it. This seed only ever targets e2e databases (hermetic CI
    // Postgres / dev), so reset login buckets.
    //
    // `RateLimitEntry.key` holds a DERIVED key since 2026-09-06 —
    // `<family>:<digest>`, see src/lib/rate-limit-key.ts — but the family is
    // kept verbatim in front precisely so this prefix delete keeps working.
    // It still clears every login bucket: `login:<ip>`, `login:user:<id>`
    // (the per-account bucket) and `login:unknown:<digest>` all live under
    // `login:`.
    const rl = await prisma.rateLimitEntry.deleteMany({
      where: { key: { startsWith: "login:" } },
    });

    console.log("E2E fixtures ready:");
    console.log(`  teacher    ${E2E_TEACHER.login} (${teacher.id})`);
    console.log(`  student    ${E2E_STUDENT.login} (${student.id})`);
    console.log(`  journey    ${E2E_JOURNEY_STUDENT.login} (${journeyStudent.id})`);
    console.log(`  waiting    ${E2E_WAITING_STUDENT.login} (${waitingStudent.id})`);
    console.log(`  class      ${E2E_CLASS.code} (${spokesClass.id})`);
    console.log(`  orientation items: ${items.length}`);
    console.log(`  login rate-limit buckets cleared: ${rl.count}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("E2E seed failed:", error);
  process.exitCode = 1;
});
