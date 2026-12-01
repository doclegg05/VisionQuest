import { isStaffRole } from "./api-error";
import { prismaAdmin } from "./db";

/**
 * FS10: the names of a student's instructors, for the Help page.
 *
 * Help is open while orientation waits on an instructor and Sage is closed,
 * so it tells the student who to ask. Only display names leave here: no email,
 * no phone, no id.
 *
 * "Current" means an `active` enrollment in a class that is not archived.
 * The read runs on prismaAdmin, as findAssignedInstructors does, because a
 * student's own database context cannot see staff rows.
 */
export async function listCurrentInstructorNames(studentId: string): Promise<string[]> {
  const enrollments = await prismaAdmin.studentClassEnrollment.findMany({
    where: { studentId, status: "active", class: { status: { not: "archived" } } },
    select: {
      class: {
        select: {
          status: true,
          instructors: {
            select: { instructor: { select: { id: true, displayName: true, isActive: true, role: true } } },
          },
        },
      },
    },
  });
  const byId = new Map<string, string>();
  for (const enrollment of enrollments) {
    if (enrollment.class.status === "archived") continue;
    for (const { instructor } of enrollment.class.instructors) {
      if (instructor.isActive && isStaffRole(instructor.role)) byId.set(instructor.id, instructor.displayName);
    }
  }
  return [...byId.values()].sort((a, b) => a.localeCompare(b));
}

/** The sentence Help shows about the student's instructors. */
export function instructorSentence(names: readonly string[]): string {
  if (names.length === 0) return "Ask your program staff for help. They can find your instructor.";
  if (names.length === 1) return `Your instructor is ${names[0]}. You can ask them in class.`;
  const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Your instructors are ${list}. You can ask them in class.`;
}
