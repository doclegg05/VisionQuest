import { redirect } from "next/navigation";
import OrientationWizard from "@/components/orientation/OrientationWizard";
import OrientationWelcomeVideo from "@/components/orientation/OrientationWelcomeVideo";
import PageIntro from "@/components/ui/PageIntro";
import { getSession } from "@/lib/auth";
import { readPageShell } from "@/lib/dashboard/signals";
import { createInitialState, parseState } from "@/lib/progression/engine";
import { isOrientationLocked, LOCKED_ORIENTATION_INTRO } from "@/lib/orientation-gate";

/**
 * Whether orientation was saved as complete before this visit, and whether
 * the session says an instructor approved it (FS10). The student layout reads
 * the same shell for this request (readPageShell is shared per request), so
 * this costs no query of its own.
 */
async function readOrientationFacts(): Promise<{ savedComplete: boolean; approved: boolean }> {
  const session = await getSession();
  if (!session) redirect("/");
  const shell = await readPageShell(session);
  const state = shell.progressionState ? parseState(shell.progressionState) : createInitialState();
  return { savedComplete: Boolean(state.orientationComplete), approved: !isOrientationLocked(session) };
}

export default async function OrientationPage() {
  const { savedComplete, approved } = await readOrientationFacts();
  return (
    <div className="page-shell">
      <PageIntro
        eyebrow="Get started"
        title="Orientation"
        description={approved ? "Watch, read, and sign each item to finish your SPOKES orientation." : LOCKED_ORIENTATION_INTRO}
      />
      <OrientationWelcomeVideo />
      <div className="surface-section p-5">
        <OrientationWizard savedComplete={savedComplete} approved={approved} />
      </div>
    </div>
  );
}
