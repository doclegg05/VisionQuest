import { redirect } from "next/navigation";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

export default async function ProfilePage() {
  await requireOrientationApproval();
  redirect("/career#career-dna");
}
