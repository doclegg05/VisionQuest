import { redirect } from "next/navigation";
import OrientationWizard from "@/components/orientation/OrientationWizard";
import OrientationWelcomeVideo from "@/components/orientation/OrientationWelcomeVideo";
import PageIntro from "@/components/ui/PageIntro";
import { getSession } from "@/lib/auth";
import { readPageShell } from "@/lib/dashboard/signals";
import { createInitialState, parseState } from "@/lib/progression/engine";

/**
 * Whether orientation was saved as complete before this visit. The student
 * layout reads the same shell for this request (readPageShell is shared per
 * request), so this costs no query of its own.
 */
async function readSavedComplete(): Promise<boolean> {
  const session = await getSession();
  if (!session) redirect("/");
  const shell = await readPageShell(session);
  const state = shell.progressionState ? parseState(shell.progressionState) : createInitialState();
  return Boolean(state.orientationComplete);
}

export default async function OrientationPage() {
  const savedComplete = await readSavedComplete();
  return (
    <div className="page-shell">
      <PageIntro
        eyebrow="Get started"
        title="Orientation"
        description="Watch, read, and sign each item to finish your SPOKES orientation."
      />
      <OrientationWelcomeVideo />
      <div className="surface-section p-5">
        <OrientationWizard savedComplete={savedComplete} />
      </div>
    </div>
  );
}
