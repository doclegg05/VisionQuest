import { redirect } from "next/navigation";
import type { Session } from "./api-error";
import { getSession } from "./auth";
import { isOrientationLocked, lockedStudentHome } from "./orientation-gate";
import { fetchWelcomeRoutingFacts } from "./progression/welcome-completion";

/**
 * FS10 page gate. The first awaited statement in every closed student page.
 *
 * An approved student costs only the session read the layout already made
 * (getSession's lookups are cached), so the page's query count does not move.
 * A locked student is sent to the tour or Orientation (`lockedStudentHome`),
 * which costs the welcome facts' reads, and only for them.
 */
export async function requireOrientationApproval(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/");
  if (isOrientationLocked(session)) {
    redirect(lockedStudentHome(await fetchWelcomeRoutingFacts(session.id)));
  }
  return session;
}
