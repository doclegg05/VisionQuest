/**
 * Gathers the scope facts `can()` needs (RH1). Thin on purpose: who manages
 * which classes and regions is decided by the existing helpers
 * (`listManagedClasses` in classroom.ts, `listRegionsForSession` in region.ts),
 * never re-derived here.
 *
 * Nothing in the app calls this yet. Queries run through `prisma`, the
 * caller's row-level-security client, so the facts never reach past what the
 * database already lets the caller see.
 */
import type { Session } from "@/lib/api-error";
import { listManagedClasses, NON_ARCHIVED_ENROLLMENT_STATUSES } from "@/lib/classroom";
import { prisma } from "@/lib/db";
import { listRegionsForSession } from "@/lib/region";
import type { Actor, Resource } from "./policy";
import type { RecordType } from "./vocabulary";

/**
 * The actor's classes include archived ones, because
 * `buildManagedStudentWhere` does not filter a class by its status. Regions
 * are the active ones `listRegionsForSession` returns.
 */
export async function loadActor(session: Session): Promise<Actor> {
  const [classes, regions] = await Promise.all([
    listManagedClasses(session, { includeArchived: true }),
    listRegionsForSession(session),
  ]);
  return {
    id: session.id,
    role: session.role,
    managedClassIds: classes.map((managedClass) => managedClass.id),
    managedRegionIds: regions.map((region) => region.id),
  };
}

/**
 * A record that belongs to one student: its classes are the student's
 * non-archived enrollments, the same statuses `buildManagedStudentWhere`
 * counts, and its regions are those classes' regions.
 */
export async function loadStudentResource(
  type: RecordType,
  studentId: string,
  ownerId: string = studentId,
): Promise<Resource> {
  const enrollments = await prisma.studentClassEnrollment.findMany({
    where: { studentId, status: { in: [...NON_ARCHIVED_ENROLLMENT_STATUSES] } },
    select: { classId: true, class: { select: { regionId: true } } },
  });
  const regionIds = enrollments.flatMap((enrollment) =>
    enrollment.class.regionId ? [enrollment.class.regionId] : [],
  );
  return {
    type,
    ownerId,
    classIds: enrollments.map((enrollment) => enrollment.classId),
    regionIds: [...new Set(regionIds)],
  };
}

/** A program-wide record: no owner, no class, no region. */
export function programResource(type: RecordType, ownerId: string | null = null): Resource {
  return { type, ownerId, classIds: [], regionIds: [] };
}
