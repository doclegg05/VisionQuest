import FormFillClient from "./FormFillClient";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

interface PageProps {
  params: Promise<{ templateId: string }>;
}

export default async function StudentFormFillPage({ params }: PageProps) {
  await requireOrientationApproval();
  const { templateId } = await params;
  return <FormFillClient templateId={templateId} />;
}
