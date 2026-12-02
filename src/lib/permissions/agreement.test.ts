import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import {
  CLASSES,
  SESSIONS,
  STUDENTS,
  actorFacts,
  fakePrisma,
  fakePrismaAdmin,
  personResource,
  request,
  sessionBox,
  statusAs,
  studentFacts,
  type Session,
} from "./agreement-fixtures";
import { CLASS_SCOPED, STUDENT_DOWNLOADS, STUDENT_SCOPED } from "./coverage";
import type { Resource } from "./policy";

/**
 * Agreement between the permission table and the checks the app runs today,
 * part 1: a student's records, their downloads, and class scope. Only
 * `@/lib/auth` (the session), `@/lib/db` (a fake client that evaluates each
 * real where clause over fixtures), `@/lib/audit` (log writes), `@/lib/storage`
 * (file bytes) and `@/lib/teacher/cohort-packets` (packet file lookups) are
 * faked. Wrappers, scope helpers and the archive and packet route handlers are
 * the production code. The cells checked come from coverage.ts.
 */

let api: typeof import("../api-error");
let classroom: typeof import("../classroom");
let policy: typeof import("./policy");
let archive: typeof import("@/app/api/teacher/students/[id]/archive/route");
let packets: typeof import("@/app/api/teacher/classes/export-packets/route");
/** The student ids the packet route asked for, set by the faked packet lookup. */
let packetIds: string[] = [];

before(async () => {
  const realAuth = await import("@/lib/auth");
  mock.module("@/lib/auth", { exports: { ...realAuth, getSession: async () => sessionBox.current } });
  mock.module("@/lib/db", { exports: { prisma: fakePrisma, prismaAdmin: fakePrismaAdmin } });
  mock.module("@/lib/audit", {
    exports: {
      logAuditEvent: async () => undefined,
      tryLogAuditEvent: async () => undefined,
      recordStudentView: async () => ({ recorded: true }),
    },
  });
  mock.module("@/lib/storage", {
    exports: {
      downloadFile: async () => ({ buffer: Buffer.from("zip") }),
      getPresignedDownloadUrl: async () => null,
    },
  });
  mock.module("@/lib/teacher/cohort-packets", {
    exports: {
      listCohortPacketStudents: async (ids: string[]) => {
        packetIds = ids;
        return [];
      },
    },
  });
  api = await import("../api-error");
  classroom = await import("../classroom");
  policy = await import("./policy");
  archive = await import("@/app/api/teacher/students/[id]/archive/route");
  packets = await import("@/app/api/teacher/classes/export-packets/route");
});

describe("withTeacherAuth + assertStaffCanManageStudent agree with can()", () => {
  for (const { recordType, actions } of STUDENT_SCOPED) {
    for (const session of Object.values(SESSIONS)) {
      for (const [studentId] of STUDENTS) {
        if (studentId === session.id) continue; // a student's own records go through own-only routes
        it(`${session.role} ${session.id} on ${studentId} (${recordType}: ${actions.join(", ")})`, async () => {
          const handler = api.withTeacherAuth(async (s: Session, _req: Request) => {
            await classroom.assertStaffCanManageStudent(s, studentId);
            return new Response("ok");
          });
          const allowed = (await statusAs(session, () => handler(request()))) === 200;
          for (const action of actions) {
            assert.equal(policy.can(actorFacts(session), action, personResource(recordType, studentId)), allowed, `${action}: route says ${allowed}`);
          }
        });
      }
    }
  }
});

/** Record types the intake packets carry (src/lib/intake/pdf-stamped-packet.ts); the rest only the archive carries. */
const PACKET_TYPES = new Set(["formsAndSignatures", "spokesRecord", "contactSettings", "studentAccount"]);

describe("downloads: the archive route and the packet route, run for real, agree with can()", () => {
  for (const session of Object.values(SESSIONS)) {
    it(`${session.role} ${session.id}`, async () => {
      packetIds = [];
      await statusAs(session, () => packets.GET(new NextRequest("http://localhost/api/teacher/classes/export-packets")));
      const inPacket = new Set(packetIds);
      for (const [studentId] of STUDENTS) {
        if (studentId === session.id) continue;
        const archiveStatus = await statusAs(session, () =>
          archive.GET(
            new NextRequest(`http://localhost/api/teacher/students/${studentId}/archive?key=archives/${studentId}/a.zip`),
            { params: Promise.resolve({ id: studentId }) },
          ),
        );
        for (const { recordType } of STUDENT_DOWNLOADS) {
          const expected = archiveStatus === 200 || (PACKET_TYPES.has(recordType) && inPacket.has(studentId));
          const resource: Resource =
            recordType === "caseNotes"
              ? { shape: "authored-person", type: "caseNotes", subjectId: studentId, authorId: "someone-else", ...studentFacts(studentId) }
              : personResource(recordType, studentId);
          assert.equal(policy.can(actorFacts(session), "export", resource), expected, `${recordType} for ${studentId}`);
        }
      }
    });
  }
});

describe("withTeacherAuth + assertStaffCanManageClass agree with can()", () => {
  for (const { recordType, actions } of CLASS_SCOPED) {
    for (const session of Object.values(SESSIONS)) {
      for (const fixture of CLASSES) {
        it(`${session.role} ${session.id} on ${fixture.id} (${recordType}: ${actions.join(", ")})`, async () => {
          const handler = api.withTeacherAuth(async (s: Session, _req: Request) => {
            await classroom.assertStaffCanManageClass(s, fixture.id);
            return new Response("ok");
          });
          const allowed = (await statusAs(session, () => handler(request()))) === 200;
          const resource: Resource = { shape: "class", type: "classRoster", classId: fixture.id, regionId: fixture.regionId, creatorId: null };
          for (const action of actions) assert.equal(policy.can(actorFacts(session), action, resource), allowed, action);
        });
      }
    }
  }
});
