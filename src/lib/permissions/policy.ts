/**
 * `can(actor, action, resource)`: one answer for one request (RH1).
 *
 * Pure: no I/O, no clock, no globals. The caller passes the scope facts (the
 * classes and regions the actor manages, the record's owner, classes and
 * regions); `scope-facts.ts` gathers them with the existing helpers in
 * `src/lib/classroom.ts` and `src/lib/region.ts`.
 *
 * Deny by default: an unknown role, record type or action answers false, and
 * so does a known one whose scope is `none`.
 *
 * Nothing in the app calls this yet (RH3 and RH4 will).
 */
import { scopeFor } from "./table";
import {
  isAction,
  isRecordType,
  isRole,
  type Scope,
} from "./vocabulary";

export interface Actor {
  /** Student.id of the signed-in account. */
  readonly id: string;
  /** Student.role as stored. Unknown values are refused. */
  readonly role: string;
  /** Classes the actor manages (instructs, or reaches through a region). */
  readonly managedClassIds: readonly string[];
  /** Regions the actor coordinates. */
  readonly managedRegionIds: readonly string[];
}

export interface Resource {
  readonly type: string;
  /**
   * The account the record belongs to: the student for a student's records,
   * the author for a case note, the creator for a link or an invite. Null for
   * program-wide records such as settings or documents.
   */
  readonly ownerId: string | null;
  /** Classes the record sits in (for a student: their non-archived enrollments). */
  readonly classIds: readonly string[];
  /** Regions the record sits in (for a student: their classes' regions). */
  readonly regionIds: readonly string[];
}

function overlaps(a: readonly string[], b: readonly string[]): boolean {
  return a.some((value) => b.includes(value));
}

/**
 * Whether `scope` reaches `resource` for `actor`. Every scope but `none`
 * includes the actor's own records, as every row-level-security branch keeps
 * its owner clause.
 */
export function scopeAllows(scope: Scope, actor: Actor, resource: Resource): boolean {
  if (scope === "none") return false;
  if (scope === "all") return true;
  if (resource.ownerId !== null && resource.ownerId === actor.id) return true;
  switch (scope) {
    case "own":
      return false;
    case "my-classes":
      return overlaps(actor.managedClassIds, resource.classIds);
    case "my-region":
      return overlaps(actor.managedRegionIds, resource.regionIds);
  }
}

export function can(actor: Actor, action: string, resource: Resource): boolean {
  if (!isRole(actor.role) || !isAction(action) || !isRecordType(resource.type)) return false;
  return scopeAllows(scopeFor(actor.role, resource.type, action), actor, resource);
}
