/**
 * Why each role needs each kind of access: the legitimate-educational-interest
 * statement FERPA expects (RH1). Every reason quotes or points to the product
 * guide or the product decisions record. A missing entry renders as "No
 * reason found" on docs/permissions/why-each-role-needs-access.md; table.test.ts
 * fails on a reason for access the table does not give.
 */
import type { RecordType, Role } from "./vocabulary";

export type Reasons = { readonly [R in Role]: Partial<Record<RecordType, string>> };

const LEARNING_MATERIAL =
  "A student sees which courses, certifications and class requirements match their goals, the third student job in the product guide.";

export const REASONS: Reasons = {
  student: {
    classRoster: "A student sees the class requirements that match their goals, the third student job in the product guide.",
    classJobBoard: LEARNING_MATERIAL,
    studentResources: LEARNING_MATERIAL,
    programSetup: LEARNING_MATERIAL,
    curriculumTemplates: LEARNING_MATERIAL,
  },
  teacher: {
    studentAccount: "Instructors invite each new student straight into a classroom (2026-11-06 decision).",
    studentWork:
      "An instructor sees goal progress and class requirements in one place and assigns the next action, the instructor jobs in the product guide. Students cannot confirm goals Sage proposes; instructors confirm them (2026-07-20 decision).",
    progressCounts: "An instructor sees goal progress in one place, the second instructor job in the product guide.",
    studentFiles: "Instructors complete orientation and file work without hunting, the first instructor job in the product guide.",
    formsAndSignatures: "Instructors complete orientation and file work without hunting, the first instructor job in the product guide.",
    intakePacket: "Instructors complete orientation and file work without hunting, the first instructor job in the product guide.",
    followUpQueue: "An instructor intervenes from a prioritized queue, the fourth instructor job in the product guide.",
    classRoster: "Instructors build their own classrooms and see only their own classes (2026-11-06 decision).",
    chatList: "No reason found. The 2026-07-20 decision says instructors get no access to chat transcripts; it does not mention these previews.",
    chatTranscript: "No reason found. The 2026-07-20 decision reads \"no teacher transcript access\". See the first item under \"Things the code does today\" on the other page.",
    failedExtractions: "No reason found for the chat text. The 2026-07-20 decision reads \"no teacher transcript access\".",
    wellbeing: "The crisis card an instructor receives includes recent mood (2026-07-20 decision). No reason found for the full mood history.",
    programSetup:
      "No reason found for every instructor. The product guide gives curriculum and operations to a lead instructor.",
  },
  coordinator: {
    intakePacket:
      "No reason found. It goes against decision R10, which keeps coordinators away from alert text and upload summaries because they can carry sensitive content (finding P23 on the other page).",
    progressCounts:
      "Coordinators need a dashboard of student results for their region; drilling down to individual students is optional (2026-11-06 decision).",
    classRoster: "Regional coordinators see their region (2026-11-06 decision).",
    regionReports: "Coordinators need a dashboard of measurable student results for their region (2026-11-06 decision).",
    staffInvites: "Regional coordinators invite instructors to their region (2026-11-06 decision).",
    regionAssignments: "Instructors belong to regional coordinators, in an organization tree (2026-11-06 decision).",
  },
  program_coordinator: {
    intakePacket:
      "No reason found. It goes against decision R10, which keeps coordinators away from alert text and upload summaries because they can carry sensitive content.",
    progressCounts: "Program coordinators see the whole state (2026-11-06 decision).",
    classRoster: "Program coordinators see the whole state (2026-11-06 decision).",
    regionReports: "Program coordinators see the whole state (2026-11-06 decision).",
    staffInvites: "Program coordinators get every coordinator permission except editing grant goals (decision R3).",
    regionAssignments: "Program coordinators get every coordinator permission except editing grant goals (decision R3).",
  },
  admin: {
    classRoster: "Administrators place applicants in a classroom (decision R17).",
    auditLog: "Staff reads of student records are logged so the program can check who looked (2026-07-20 decision). Someone must be able to read that log.",
    staffInvites: "Only an administrator can make a link-only invite (decisions R18 and R21).",
    spokesRecord: "Only administrators create referrals that are not yet linked to a student (decision R16).",
  },
  cdc: {},
};
