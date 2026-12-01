import GoalPlanFocus from "@/components/goals/GoalPlanFocus";
import ResourceLibrary from "@/components/resources/ResourceLibrary";
import AskSageLink from "@/components/sage/AskSageLink";
import PageIntro from "@/components/ui/PageIntro";
import DocumentBrowser from "@/components/documents/DocumentBrowser";
import { getStudentGoalPlanData } from "@/lib/goal-plan-data";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

export default async function ResourcesPage() {
  const session = await requireOrientationApproval();

  const { goals, goalPlans } = await getStudentGoalPlanData(session.id);

  return (
    <div className="page-shell">
      <PageIntro
        eyebrow="Reference library"
        title="Forms & Documents"
        description="Find program forms, certification guides, and compliance documents here. View, download, or print any of them."
      />
      <GoalPlanFocus
        title="Goal-aligned resource plan"
        description="Use these forms, documents, and steps to move your goals forward."
        goals={goals}
        goalPlans={goalPlans}
        resourceTypes={["form", "document", "orientation", "portfolio_task"]}
        emptyMessage="Once your goals are in place, matching forms, documents, and next-step resources will show up here."
        emptyAction={
          <AskSageLink
            prompt="Help me figure out which form, document, or portfolio step I should handle next for my current goals."
            label="Ask Sage what document I need"
          />
        }
      />
      <div className="surface-section p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              Action forms
            </p>
            <h2 className="mt-2 font-display text-2xl text-[var(--ink-strong)]">SPOKES Form Library</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ink-muted)]">
              Open the form you need. Upload it when required. Your paperwork stays linked to your goals.
            </p>
          </div>
        </div>
        <ResourceLibrary />
      </div>
      <div className="surface-section p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              Reference docs
            </p>
            <h2 className="mt-2 font-display text-2xl text-[var(--ink-strong)]">Document Library</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ink-muted)]">
              Find program guides, certification references, and printable documents here anytime.
            </p>
          </div>
        </div>
        <div className="mt-6">
          <DocumentBrowser />
        </div>
      </div>
    </div>
  );
}
