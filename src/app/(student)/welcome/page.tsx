import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { fetchWelcomeRoutingFacts } from "@/lib/progression/welcome-completion";
import { shouldLeaveWelcome } from "@/lib/progression/welcome-routing";
import { DemoPrivacyNotice } from "@/components/demo/DemoPrivacyNotice";
import WelcomeFlow from "./WelcomeFlow";
import { TOUR_AGAIN_PARAM, isTourAgain } from "./tour-again";

interface WelcomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function WelcomePage({ searchParams }: WelcomePageProps) {
  const session = await getSession();
  if (!session) redirect("/");

  // A student who asked for the tour again from Help gets it, whatever they
  // have done since.
  const tourAgain = isTourAgain((await searchParams)[TOUR_AGAIN_PARAM]);

  // Has this student outgrown the intro? Only facts the welcome flow cannot
  // itself produce may answer yes — see shouldLeaveWelcome. This page used to
  // treat "a Progression row exists" as activity, which the layout's own
  // ProgressionProvider creates on mount, so the flow evicted its own student.
  if (!tourAgain && shouldLeaveWelcome(await fetchWelcomeRoutingFacts(session.id))) {
    redirect("/dashboard");
  }

  // The first screen a demo student sees has no chat box yet, so the privacy
  // warning goes here, read from the server session.
  return (
    <>
      {session.demoAccount === "student" && (
        <div className="mx-auto max-w-lg px-4 pt-2">
          <DemoPrivacyNotice />
        </div>
      )}
      {/* Keyed on the mode: a first run that becomes a replay without a
          remount would keep the first run's ending. */}
      <WelcomeFlow
        key={tourAgain ? "again" : "first"}
        studentName={session.displayName}
        tourAgain={tourAgain}
      />
    </>
  );
}
