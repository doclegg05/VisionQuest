import { redirect } from "next/navigation";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

export default async function JobsPage() {
  await requireOrientationApproval();
  redirect("/career#jobs");
}
