/**
 * Which cells rest on which proof (RH1). The agreement tests iterate these
 * lists, so a case removed here is a case no longer run, and the owner's page
 * prints the shares computed from them: the page cannot claim a check that
 * is not in a list.
 */
import { RECORD_TABLES, type ClassifiedModel, type TypeOfShape } from "./records";
import { RLS_SHAPES, type DbAction } from "./rls-model";
import { shapeFor } from "./rls-compare";
import { ACTIONS, RECORD_TYPES, type Action, type RecordType } from "./vocabulary";

export interface CheckedCells<T extends RecordType = RecordType> {
  readonly recordType: T;
  readonly actions: readonly Action[];
}

/**
 * The instructor scope check on one student's records: withTeacherAuth plus
 * assertStaffCanManageStudent, which /api/teacher/students/[id]/**, the student
 * archive and AI Review call.
 */
export const STUDENT_SCOPED: readonly CheckedCells<TypeOfShape<"person">>[] = [
  { recordType: "studentWork", actions: ["read", "create", "update", "delete", "approve", "export"] },
  { recordType: "studentAccount", actions: ["read", "update"] },
  { recordType: "studentFiles", actions: ["read"] },
  { recordType: "formsAndSignatures", actions: ["read", "create", "update", "delete", "approve"] },
  { recordType: "intakePacket", actions: ["read"] },
  { recordType: "spokesRecord", actions: ["read", "create", "update", "delete"] },
  { recordType: "jobSearch", actions: ["read"] },
  { recordType: "appointments", actions: ["read", "create", "update"] },
  { recordType: "chatList", actions: ["read"] },
  { recordType: "chatTranscript", actions: ["read"] },
  { recordType: "wellbeing", actions: ["read"] },
  { recordType: "sageMemory", actions: ["read", "update", "delete"] },
  { recordType: "sageSuggestions", actions: ["read", "create", "update", "delete"] },
  { recordType: "failedExtractions", actions: ["read", "update"] },
  { recordType: "followUpQueue", actions: ["read", "update"] },
];

/** Downloads through the archive route and the packet route, each run as a real handler or with its real helpers. */
export const STUDENT_DOWNLOADS: readonly CheckedCells<TypeOfShape<"person"> | "caseNotes">[] = [
  { recordType: "studentWork", actions: ["export"] },
  { recordType: "studentAccount", actions: ["export"] },
  { recordType: "studentFiles", actions: ["export"] },
  { recordType: "formsAndSignatures", actions: ["export"] },
  { recordType: "intakePacket", actions: ["export"] },
  { recordType: "spokesRecord", actions: ["export"] },
  { recordType: "jobSearch", actions: ["export"] },
  { recordType: "connections", actions: ["export"] },
  { recordType: "contactSettings", actions: ["export"] },
  { recordType: "appointments", actions: ["export"] },
  { recordType: "chatList", actions: ["export"] },
  { recordType: "chatTranscript", actions: ["export"] },
  { recordType: "wellbeing", actions: ["export"] },
  { recordType: "sageSuggestions", actions: ["export"] },
  { recordType: "failedExtractions", actions: ["export"] },
  { recordType: "followUpQueue", actions: ["export"] },
  { recordType: "caseNotes", actions: ["export"] },
];

/** The case-note route's PATCH and DELETE handlers, run for real. */
export const CASE_NOTE_ROUTE: readonly CheckedCells[] = [{ recordType: "caseNotes", actions: ["update", "delete"] }];

/** withTeacherAuth plus assertStaffCanManageClass. */
export const CLASS_SCOPED: readonly CheckedCells[] = [{ recordType: "classRoster", actions: ["update"] }];

/** withCoordinatorAuth plus coordinatorHasRegion. */
export const REGION_SCOPED: readonly CheckedCells[] = [
  { recordType: "regionReports", actions: ["read", "export"] },
  { recordType: "grantGoals", actions: ["create", "update"] },
];

/** assertInviterRole, createStaffInvite and revokeStaffInvite, run for real. */
export const INVITES: readonly CheckedCells[] = [{ recordType: "staffInvites", actions: ["create", "delete"] }];

/** Plain wrappers whose routes take no further scope. */
export const WRAPPER_GATES: readonly CheckedCells[] = [
  { recordType: "aiSettings", actions: ["read", "update"] },
  { recordType: "auditLog", actions: ["read"] },
  { recordType: "employers", actions: ["read"] },
  { recordType: "programSetup", actions: ["create"] },
];

const AGREEMENT_LISTS: readonly (readonly CheckedCells[])[] = [
  STUDENT_SCOPED, STUDENT_DOWNLOADS, CASE_NOTE_ROUTE, CLASS_SCOPED, REGION_SCOPED, INVITES, WRAPPER_GATES,
];

const pairKey = (recordType: RecordType, action: Action) => `${recordType}|${action}`;

/** (record type, action) pairs an agreement test checks against the real code. */
export function agreementPairs(): ReadonlySet<string> {
  return new Set(AGREEMENT_LISTS.flatMap((list) => list.flatMap((cells) => cells.actions.map((action) => pairKey(cells.recordType, action)))));
}

function probedActions(recordType: RecordType): DbAction[] {
  const tables: readonly ClassifiedModel[] = RECORD_TABLES[recordType];
  return tables.flatMap((table): DbAction[] => {
    const shape = shapeFor(recordType, table);
    if (!shape) return [];
    switch (RLS_SHAPES[shape].writes) {
      case "none":
        return ["read"];
      case "update":
        return ["read", "update"];
      case "create-update":
        return ["read", "create", "update"];
      case "create-update-delete":
        return ["read", "create", "update", "delete"];
    }
  });
}

/** (record type, action) pairs the database test checks, on at least one of the record type's tables. */
export function databasePairs(): ReadonlySet<string> {
  return new Set(RECORD_TYPES.flatMap((recordType) => probedActions(recordType).map((action) => pairKey(recordType, action))));
}

export interface CoverageShares {
  readonly total: number;
  readonly agreement: number;
  readonly database: number;
  readonly either: number;
  readonly both: number;
  readonly readingOnly: number;
}

export function coverageShares(): CoverageShares {
  const agreement = agreementPairs();
  const database = databasePairs();
  const all = RECORD_TYPES.flatMap((recordType) => ACTIONS.map((action) => pairKey(recordType, action)));
  const either = all.filter((key) => agreement.has(key) || database.has(key)).length;
  return {
    total: all.length,
    agreement: all.filter((key) => agreement.has(key)).length,
    database: all.filter((key) => database.has(key)).length,
    either,
    both: all.filter((key) => agreement.has(key) && database.has(key)).length,
    readingOnly: all.length - either,
  };
}
