import type { Prisma } from "@prisma/client";

/**
 * When the student home page shows the signed-form banner (owner decision R5):
 * only for an account that intake made, and only while no signed intake packet
 * is on file. A teacher-created account never sees it.
 *
 * No field records how an account was made. `Student.mustChangePassword` is
 * the nearest stored fact: intake provisioning is the only code that sets it
 * (src/lib/intake/provision.ts) and nothing clears it. It marks both intake
 * doors, the public QR form and the staff webhook. It is a sign-in flag, not
 * an origin field, so needs-intake-signature.test.ts fails when any other code
 * starts to read or write it.
 */

/** FormSubmission ids that mean a signed intake packet is on file. */
export const INTAKE_PACKET_FORM_IDS = ["orientation-intake", "student-intake"] as const;

/** One read of the student's own row answers both banner facts. */
export const INTAKE_SIGNATURE_SELECT = {
  mustChangePassword: true,
  _count: {
    select: {
      formSubmissions: { where: { formId: { in: [...INTAKE_PACKET_FORM_IDS] } } },
    },
  },
} satisfies Prisma.StudentSelect;

export type IntakeSignatureRow = Prisma.StudentGetPayload<{
  select: typeof INTAKE_SIGNATURE_SELECT;
}>;

/** Who made the account, as far as the banner can tell. */
export type AccountOrigin = "intake" | "other";

export interface IntakeSignatureFacts {
  origin: AccountOrigin;
  signedPacketCount: number;
}

/** A missing row reads as "other" with no packets, so it shows no banner. */
export function intakeSignatureFacts(row: IntakeSignatureRow | null): IntakeSignatureFacts {
  return {
    origin: row?.mustChangePassword === true ? "intake" : "other",
    signedPacketCount: row?._count.formSubmissions ?? 0,
  };
}

export function needsIntakeSignature(facts: IntakeSignatureFacts): boolean {
  return facts.origin === "intake" && facts.signedPacketCount === 0;
}
