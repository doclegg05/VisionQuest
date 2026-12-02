/**
 * `can(actor, action, resource)`: one answer for one request (RH1).
 *
 * Pure: no I/O, no clock, no globals. The caller passes the scope facts. The
 * record type decides which facts those are (`RECORD_SHAPE`), so a resource
 * of the wrong shape does not compile.
 *
 * Deny by default: an unknown role, action or record type, an empty id, a
 * shape that does not match the record type, or a grant whose facts the
 * resource lacks answers false. Untyped input goes through `parseRequest` in
 * vocabulary.ts first.
 *
 * FACTS TAKEN ON TRUST. `can()` checks nothing against the database. It
 * believes, without checking:
 *   - that a person resource's subject is a student account where a cell
 *     says "my classes" (buildManagedStudentWhere also requires role
 *     "student"; see TABLE_LIMITS in limits.ts);
 *   - the actor's managed classes and regions, and enrolled classes;
 *   - a record's classes and regions (a student's non-archived enrollments);
 *   - a program record's `published` flag, and who created or wrote a record.
 * The task that first calls `can()` (RH3) must build these facts with the
 * existing helpers (listManagedClasses, listRegionsForSession,
 * buildManagedStudentWhere in classroom.ts and region.ts), never by hand.
 *
 * Nothing in the app calls this yet (RH3 and RH4 will).
 */
import { RECORD_SHAPE, type TypeOfShape } from "./records";
import { cellFor } from "./table";
import { inviteNeedsRegion } from "../org-roles";
import { isAction, isRecordType, isRole, type Action, type Grant, type InvitedRole } from "./vocabulary";

export interface Actor {
  /** Student.id of the signed-in account. */
  readonly id: string;
  /** Student.role as stored, from the session token. Unknown values are refused. */
  readonly role: string;
  /** Classes the actor manages: instructs, or reaches through a region or the whole state. */
  readonly managedClassIds: readonly string[];
  /** Regions the actor coordinates. */
  readonly managedRegionIds: readonly string[];
  /** Classes the actor is enrolled in as a student. */
  readonly enrolledClassIds: readonly string[];
}

/** About one person. `classIds` are the subject's non-archived enrollments. */
export interface PersonResource {
  readonly shape: "person";
  readonly type: TypeOfShape<"person">;
  readonly subjectId: string;
  readonly classIds: readonly string[];
  readonly regionIds: readonly string[];
}

/** About one student and written by someone (a case note). */
export interface AuthoredPersonResource {
  readonly shape: "authored-person";
  readonly type: TypeOfShape<"authored-person">;
  readonly subjectId: string;
  readonly authorId: string;
  readonly classIds: readonly string[];
  readonly regionIds: readonly string[];
}

export interface ClassResource {
  readonly shape: "class";
  readonly type: TypeOfShape<"class">;
  readonly classId: string;
  readonly regionId: string | null;
  /** SpokesClass.createdById, when the class records one. */
  readonly creatorId: string | null;
}

export interface RegionResource {
  readonly shape: "region";
  readonly type: TypeOfShape<"region">;
  readonly regionId: string;
}

export interface InviteResource {
  readonly shape: "invite";
  readonly type: TypeOfShape<"invite">;
  readonly inviterId: string;
  readonly regionId: string | null;
  readonly invitedRole: InvitedRole;
}

export interface ProgramResource {
  readonly shape: "program";
  readonly type: TypeOfShape<"program">;
  readonly creatorId: string | null;
  /** False for an archived event, an inactive pathway or snippet, a draft form. */
  readonly published: boolean;
}

export type Resource =
  | PersonResource
  | AuthoredPersonResource
  | ClassResource
  | RegionResource
  | InviteResource
  | ProgramResource;

/** True when `id` names someone: an empty id never matches anything. */
function sameId(a: string | null, b: string): boolean {
  return a !== null && a !== "" && a === b;
}

function overlaps(mine: readonly string[], theirs: readonly string[]): boolean {
  return theirs.some((value) => value !== "" && mine.includes(value));
}

function regionOf(resource: Resource): string | null {
  switch (resource.shape) {
    case "class":
    case "region":
    case "invite":
      return resource.regionId;
    default:
      return null;
  }
}

function inMyClasses(actor: Actor, resource: Resource): boolean {
  switch (resource.shape) {
    case "person":
    case "authored-person":
      return overlaps(actor.managedClassIds, resource.classIds);
    case "class":
      return overlaps(actor.managedClassIds, [resource.classId]);
    default:
      return false;
  }
}

function inMyRegion(actor: Actor, resource: Resource): boolean {
  if (resource.shape === "person" || resource.shape === "authored-person") {
    return overlaps(actor.managedRegionIds, resource.regionIds);
  }
  const regionId = regionOf(resource);
  return regionId !== null && overlaps(actor.managedRegionIds, [regionId]);
}

function createdByActor(actor: Actor, resource: Resource): boolean {
  switch (resource.shape) {
    case "program":
    case "class":
      return sameId(resource.creatorId, actor.id);
    case "invite":
      return sameId(resource.inviterId, actor.id);
    case "authored-person":
      return sameId(resource.authorId, actor.id);
    default:
      return false;
  }
}

/** Whether one grant reaches `resource` for `actor`. Exported for the database test. */
export function grantAllows(grant: Grant, actor: Actor, resource: Resource): boolean {
  switch (grant.kind) {
    case "all":
      return true;
    case "self":
      return (resource.shape === "person" || resource.shape === "authored-person") && sameId(resource.subjectId, actor.id);
    case "enrolled":
      return resource.shape === "class" && overlaps(actor.enrolledClassIds, [resource.classId]);
    case "my-classes":
      return inMyClasses(actor, resource);
    case "my-region":
      return inMyRegion(actor, resource);
    case "published":
      return resource.shape === "program" && resource.published;
    case "created-by-me":
      return createdByActor(actor, resource);
    case "wrote-it-and-my-classes":
      return resource.shape === "authored-person" && sameId(resource.authorId, actor.id) && inMyClasses(actor, resource);
    case "invite":
      // assertMayInvite: the role must be invitable by the actor, and a role
      // that needs a region must name one the actor reaches (any, for "all").
      if (resource.shape !== "invite" || !grant.roles.includes(resource.invitedRole)) return false;
      if (!inviteNeedsRegion(resource.invitedRole)) return true;
      if (resource.regionId === null || resource.regionId === "") return false;
      return grant.reach === "all" || inMyRegion(actor, resource);
  }
}

/** Whether any grant in `cell` reaches `resource`. */
export function cellAllows(cell: readonly Grant[], actor: Actor, resource: Resource): boolean {
  return cell.some((grant) => grantAllows(grant, actor, resource));
}

export function can(actor: Actor, action: Action, resource: Resource): boolean {
  // Typed callers cannot pass an unknown action or record type, but an untyped
  // one can, and the answer must then be no rather than an exception.
  if (actor.id === "" || !isRole(actor.role) || !isAction(action) || !isRecordType(resource.type)) return false;
  if (RECORD_SHAPE[resource.type] !== resource.shape) return false;
  return cellAllows(cellFor(actor.role, resource.type, action), actor, resource);
}
