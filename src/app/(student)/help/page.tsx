import { getSession } from "@/lib/auth";
import { HelpView } from "@/components/help/HelpView";
import { listCurrentInstructorNames } from "@/lib/help-instructors";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { isOrientationLocked } from "@/lib/orientation-gate";

/**
 * Help is open to every student, including one whose orientation waits on
 * an instructor (FS10). The view is HelpView; this page reads the session and
 * the student's instructors' names.
 */
export default async function HelpPage() {
  const session = await getSession();
  const locked = session ? isOrientationLocked(session) : true;
  return <HelpView locked={locked} instructorNames={session ? await readInstructorNames(session.id) : []} />;
}

/** A failed read shows "ask your program staff" rather than failing the page with the crisis lines on it. */
async function readInstructorNames(studentId: string): Promise<string[]> {
  try {
    return await listCurrentInstructorNames(studentId);
  } catch (error) {
    logger.error("Help could not read the student's instructors", { surface: "help", error: errorForLog(error) });
    return [];
  }
}
