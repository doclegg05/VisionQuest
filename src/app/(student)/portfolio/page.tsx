import { getStudentNextStep } from "@/lib/progression/student-next-step";
import { PathToEmployment } from "@/components/progression/PathToEmployment";
import PortfolioPage from "@/components/portfolio/PortfolioPage";
import PageIntro from "@/components/ui/PageIntro";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

export default async function Portfolio() {
  const session = await requireOrientationApproval();

  const nextStep = await getStudentNextStep(session.id);

  return (
    <div className="page-shell space-y-6">
      <PathToEmployment
        currentStepKey={nextStep.currentStepKey}
        title={nextStep.title}
        description={nextStep.description}
        whyItMatters={nextStep.whyItMatters}
        actionLabel={nextStep.actionLabel}
        actionLink={nextStep.actionLink}
        steps={nextStep.steps}
        variant="compact"
      />
      <PageIntro
        eyebrow="Career story"
        title="Portfolio"
        description="Show off your work and certifications. Build a resume you can share with confidence."
      />
      <PortfolioPage />
    </div>
  );
}
