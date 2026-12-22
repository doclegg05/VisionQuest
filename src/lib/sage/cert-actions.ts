/**
 * Certification self-report actions for Sage tools.
 *
 * `mark_certification_complete` writes through certification-progress.ts, the
 * same module the Certifications page uses, and `lookup_cert_progress` finds
 * the same Ready to Work family row that page shows.
 *
 * The lookup is read-only. The Certification row (and its cert_started XP)
 * is created by GET /api/certifications when the student opens the
 * Certifications page — never by a read-tier agent tool (SAGE-03 / VQ-R-009).
 */

import { prisma } from "@/lib/db";
import { syncStudentAlerts } from "@/lib/advising";
import { submitRequirement } from "@/lib/certification-progress";
import { READY_TO_WORK_CERT_TYPE, READY_TO_WORK_FAMILY_CERT_TYPES } from "@/lib/certifications";
import { recomputeCertificationStatus } from "@/lib/certification-service";

/** A checklist item as its template defines it — what the student will need to do. */
export interface CertTemplateView {
  label: string;
  required: boolean;
  needsFile: boolean;
  needsVerify: boolean;
}

/** A checklist item on the student's own certification, with the id needed to mark it. */
export interface CertRequirementView extends CertTemplateView {
  requirementId: string;
  completed: boolean;
  hasFile: boolean;
  /** Completed by the student but still pending instructor verification. */
  awaitingVerification: boolean;
}

export type CertProgress =
  /** No Certification row yet: the checklist exists only as templates. */
  | { started: false; total: number; requirements: CertTemplateView[] }
  | {
      started: true;
      certificationId: string;
      status: string;
      requirements: CertRequirementView[];
      done: number;
      total: number;
    };

/**
 * The student's Ready-to-Work progress, read-only. Returns null when no
 * templates are seeded, a not-started view when the student has no
 * Certification row, and otherwise the row's requirements with the ids
 * `mark_certification_complete` needs.
 */
export async function lookupCertProgress(studentId: string): Promise<CertProgress | null> {
  const templates = await prisma.certTemplate.findMany({
    where: { certType: READY_TO_WORK_CERT_TYPE },
    orderBy: { sortOrder: "asc" },
  });
  if (templates.length === 0) return null;

  const total = templates.filter((t) => t.required).length;

  const existing = await prisma.certification.findFirst({
    where: { studentId, certType: { in: [...READY_TO_WORK_FAMILY_CERT_TYPES] } },
    select: { id: true, certType: true },
  });
  if (!existing) {
    return { started: false, total, requirements: templates.map(toTemplateView) };
  }

  const cert = await recomputeCertificationStatus(existing.id, existing.certType);

  const requirements: CertRequirementView[] = templates.map((t) => {
    const req = cert.requirements.find((r) => r.templateId === t.id);
    const completed = req?.completed ?? false;
    return {
      ...toTemplateView(t),
      requirementId: req?.id ?? "",
      completed,
      hasFile: Boolean(req?.fileId),
      awaitingVerification: completed && t.needsVerify && !req?.verifiedBy,
    };
  });
  const done = requirements.filter((r) => r.required && r.completed).length;

  return { started: true, certificationId: cert.id, status: cert.status, requirements, done, total };
}

function toTemplateView(template: CertTemplateView): CertTemplateView {
  return {
    label: template.label,
    required: template.required,
    needsFile: template.needsFile,
    needsVerify: template.needsVerify,
  };
}

export type MarkRequirementResult =
  | { ok: false; reason: string }
  | { ok: true; label: string; certCompleted: boolean; awaitingVerification: boolean };

/** Self-report one requirement as complete, for Sage: the shared write, with refusals in plain words. */
export async function markRequirementComplete(params: {
  studentId: string;
  requirementId: string;
  fileId?: string | null;
}): Promise<MarkRequirementResult> {
  const result = await submitRequirement({ ...params, completed: true });
  if (!result.ok) {
    if (result.reason === "invalid") return { ok: false, reason: result.message };
    return {
      ok: false,
      reason:
        result.reason === "file_not_found"
          ? "That attached file wasn't found on your account."
          : "That certification item wasn't found on your account.",
    };
  }

  await syncStudentAlerts(params.studentId);

  const { label, certCompleted, awaitingVerification } = result;
  return { ok: true, label, certCompleted, awaitingVerification };
}
