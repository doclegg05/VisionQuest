/**
 * The writes that move a certification checklist forward: a student submits a
 * requirement, an instructor signs one off. Every path goes through here (the
 * Certifications page, a portfolio upload, Sage's tool, the instructor route)
 * so each one leaves the record in the same state:
 *
 *   - a student's claim marks the certification self-reported and clears any
 *     earlier instructor sign-off on it;
 *   - the status is worked out again from the whole checklist;
 *   - a completed certification awards `cert_earned`, once, whoever's write
 *     completed it.
 *
 * Callers still own two things: checking that staff may manage the student
 * before `verifyRequirement`, and the alert sync, because a student's response
 * must not wait for it and an instructor's must (src/lib/after-response.ts).
 */
import type { Prisma } from "@prisma/client";
import { recomputeCertificationStatus } from "./certification-service";
import { validateRequirementUpdate } from "./certifications";
import { prisma, type AppTransactionClient } from "./db";
import { errorForLog } from "./log-error";
import { logger } from "./logger";
import { OUTCOME_VERIFICATION } from "./outcome-verification";
import { recordCertificationEarned } from "./progression/engine";
import { awardEvent } from "./progression/events";

const CERT_EARNED_XP = 100;

export interface SubmitRequirementInput<T> {
  studentId: string;
  requirementId: string;
  /** Omit to leave the item's completion as it is. */
  completed?: boolean;
  /** Omit to keep the current file; null removes it. */
  fileId?: string | null;
  notes?: string;
  /** A write that must commit with the requirement or not at all. Use only `tx` inside it. */
  alongside?: (tx: AppTransactionClient) => Promise<T>;
}

export type SubmitRequirementResult<T> =
  | { ok: false; reason: "requirement_not_found" | "file_not_found" }
  | { ok: false; reason: "invalid"; message: string }
  | {
      ok: true;
      label: string;
      certCompleted: boolean;
      awaitingVerification: boolean;
      /** What `alongside` returned. */
      alongside: T | undefined;
    };

function loadRequirement(requirementId: string) {
  return prisma.certRequirement.findFirst({
    where: { id: requirementId },
    include: {
      certification: { select: { studentId: true } },
      template: {
        select: { id: true, label: true, certType: true, required: true, needsFile: true, needsVerify: true },
      },
    },
  });
}

type LoadedRequirement = NonNullable<Awaited<ReturnType<typeof loadRequirement>>>;

/** The student's own claim about one checklist item. Refusals are returned; nothing is written for them. */
export async function submitRequirement<T = undefined>(
  input: SubmitRequirementInput<T>,
): Promise<SubmitRequirementResult<T>> {
  const { studentId, requirementId, completed, fileId, notes, alongside } = input;

  const requirement = await loadRequirement(requirementId);
  if (!requirement || requirement.certification.studentId !== studentId) {
    return { ok: false, reason: "requirement_not_found" };
  }
  if (fileId) {
    const file = await prisma.fileUpload.findFirst({ where: { id: fileId, studentId }, select: { id: true } });
    if (!file) return { ok: false, reason: "file_not_found" };
  }

  const verifiedBy = completed === false ? null : requirement.verifiedBy;
  if (completed !== undefined || fileId !== undefined) {
    const message = validateRequirementUpdate(requirement.template, {
      templateId: requirement.templateId,
      completed: completed ?? requirement.completed,
      verifiedBy,
      fileId: fileId !== undefined ? fileId || null : requirement.fileId,
    });
    if (message) return { ok: false, reason: "invalid", message };
  }

  const data: Prisma.CertRequirementUncheckedUpdateInput = {
    ...(completed !== undefined ? completionFields(completed, requirement) : {}),
    ...(fileId !== undefined ? { fileId: fileId || null } : {}),
    ...(notes !== undefined ? { notes } : {}),
  };

  const extra = await prisma.$transaction(async (tx) => {
    const created = await alongside?.(tx);
    await tx.certRequirement.update({ where: { id: requirementId }, data });
    if (completed) {
      await tx.certification.update({
        where: { id: requirement.certificationId },
        data: { verificationStatus: OUTCOME_VERIFICATION.SELF_REPORTED, verifiedBy: null, verifiedAt: null },
      });
    }
    return created;
  });

  // A failed award is thrown so the student's retry can put it right: the
  // writes above and the award are both safe to repeat. An `alongside` write
  // is not (a retry would create it twice), so there the failure is logged.
  const certCompleted = await settleCertification(requirement, alongside ? "log" : "throw");

  return {
    ok: true,
    label: requirement.template.label,
    certCompleted,
    awaitingVerification: (completed ?? requirement.completed) && requirement.template.needsVerify && !verifiedBy,
    alongside: extra,
  };
}

/** Saving a finished item again keeps the date it was first finished. */
function completionFields(completed: boolean, current: LoadedRequirement) {
  if (!completed) return { completed, completedAt: null, verifiedBy: null, verifiedAt: null };
  return { completed, completedAt: (current.completed && current.completedAt) || new Date() };
}

export interface VerifyRequirementInput {
  requirement: {
    id: string;
    certificationId: string;
    certification: { studentId: string };
    template: { certType: string };
  };
  verified: boolean;
  verifierId: string;
}

/**
 * An instructor's sign-off on one completed item, or its removal. The caller
 * has already checked that this instructor manages the student. A failed award
 * is logged, never thrown: the sign-off is saved and must still be audited,
 * and signing off again retries the award.
 */
export async function verifyRequirement({ requirement, verified, verifierId }: VerifyRequirementInput): Promise<void> {
  await prisma.certRequirement.update({
    where: { id: requirement.id },
    data: { verifiedBy: verified ? verifierId : null, verifiedAt: verified ? new Date() : null },
  });
  await settleCertification(requirement, "log");
}

/**
 * Work the status out again and award a completed certification. Returns
 * whether it is complete. The checklist is found by the template's certType,
 * not the certification's: a row filed under another catalog id still holds
 * the Ready to Work checklist, and no templates exist under its own id.
 */
async function settleCertification(
  { certificationId, certification, template }: Omit<VerifyRequirementInput["requirement"], "id">,
  onAwardFailure: "throw" | "log",
): Promise<boolean> {
  const { status } = await recomputeCertificationStatus(certificationId, template.certType);
  if (status !== "completed") return false;

  try {
    // Idempotent on the certification, so every completed write may ask.
    await awardEvent({
      studentId: certification.studentId,
      eventType: "cert_earned",
      sourceType: "certification",
      sourceId: certificationId,
      xp: CERT_EARNED_XP,
      mutate: recordCertificationEarned,
      // Without this a failed ledger insert returns false, which reads as "already awarded".
      rethrowOnFailure: true,
    });
  } catch (error) {
    logger.error("Failed to record certification earned", { error: errorForLog(error) });
    if (onAwardFailure === "throw") throw error;
  }
  return true;
}
