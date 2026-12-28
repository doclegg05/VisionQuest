import { NextResponse } from "next/server";
import { z } from "zod";
import { syncStudentAlerts } from "@/lib/advising";
import { deferPerStudent } from "@/lib/after-response";
import { prisma } from "@/lib/db";
import {
  getCertificationProgress,
  READY_TO_WORK_CERT_TYPE,
  READY_TO_WORK_FAMILY_CERT_TYPES,
} from "@/lib/certifications";
import { CERTIFICATIONS } from "@/lib/spokes/certifications";
import { submitRequirement } from "@/lib/certification-progress";
import { recomputeCertificationStatus } from "@/lib/certification-service";
import { withAuth, badRequest, notFound } from "@/lib/api-error";
import { parseBody } from "@/lib/schemas";
import { recordCertificationStarted } from "@/lib/progression/engine";
import { awardEvent } from "@/lib/progression/events";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";

const certUpdateSchema = z.object({
  requirementId: z.string().cuid(),
  completed: z.boolean().optional(),
  fileId: z.string().cuid().optional().nullable(),
  notes: z.string().max(2000).optional(),
});

// GET — get student's certification with requirements
export const GET = withAuth(async (session, req: Request) => {
  const { searchParams } = new URL(req.url);
  const shouldEnsureCertification = searchParams.get("ensure") !== "false";

  // D7 (2026-09-07): an optional catalog certId — validated against the
  // SPOKES catalog (src/lib/spokes/certifications.ts) — picks which
  // specific credential a newly-created Certification row represents.
  // Absent, it defaults to the legacy "ready-to-work" certType exactly as
  // before, so existing clients keep working unchanged.
  const certIdParam = searchParams.get("certId");
  let targetCertType: string = READY_TO_WORK_CERT_TYPE;
  if (certIdParam) {
    const catalogMatch = CERTIFICATIONS.find((entry) => entry.id === certIdParam);
    if (!catalogMatch) {
      throw badRequest("Unknown certification id.");
    }
    targetCertType = catalogMatch.id;
  }

  // Get all templates — the generic Ready-to-Work checklist (attendance,
  // resume, cover letter, mock interview, …) applies to any certId a
  // student pursues, so this stays keyed to the literal legacy certType
  // regardless of targetCertType.
  const templates = await prisma.certTemplate.findMany({
    where: { certType: READY_TO_WORK_CERT_TYPE },
    orderBy: { sortOrder: "asc" },
  });

  // Get or create certification record. Looked up by the Ready-to-Work
  // FAMILY (READY_TO_WORK_FAMILY_CERT_TYPES), not an exact "ready-to-work"
  // match: a family-member row (e.g. certType "workkeys-ncrc") already on
  // file must be found here so re-opening this page never creates a
  // second, duplicate checklist under a different certType for the same
  // student.
  let cert = await prisma.certification.findFirst({
    where: { studentId: session.id, certType: { in: [...READY_TO_WORK_FAMILY_CERT_TYPES] } },
    include: { requirements: true },
  });

  if (!cert && templates.length > 0 && shouldEnsureCertification) {
    // Auto-create certification and requirement records from templates
    cert = await prisma.certification.create({
      data: {
        studentId: session.id,
        certType: targetCertType,
        requirements: {
          create: templates.map((t) => ({
            templateId: t.id,
          })),
        },
      },
      include: { requirements: true },
    });

    // Record certification started for progression
    try {
      await awardEvent({
        studentId: session.id,
        eventType: "cert_started",
        sourceType: "certification",
        sourceId: cert.id,
        xp: 25,
        mutate: (state) => recordCertificationStarted(state),
        rethrowOnFailure: false,
      });
    } catch (err) {
      logger.error("Failed to record certification started", { error: errorForLog(err) });
    }
  }

  if (!cert) {
    const requirements = templates.map((t) => ({
      id: null,
      templateId: t.id,
      label: t.label,
      description: t.description,
      url: t.url,
      required: t.required,
      needsFile: t.needsFile,
      needsVerify: t.needsVerify,
      completed: false,
      completedAt: null,
      verifiedBy: null,
      verifiedAt: null,
      fileId: null,
      notes: null,
    }));
    const { total, done } = getCertificationProgress(templates, requirements);

    return NextResponse.json({
      certification: null,
      templates,
      requirements,
      total,
      done,
      studentName: session.displayName,
    });
  }

  cert = await recomputeCertificationStatus(cert.id, cert.certType);

  // Merge template info with requirement progress
  const requirements = templates.map((t) => {
    const req = cert!.requirements.find((r) => r.templateId === t.id);
    return {
      id: req?.id || null,
      templateId: t.id,
      label: t.label,
      description: t.description,
      url: t.url,
      required: t.required,
      needsFile: t.needsFile,
      needsVerify: t.needsVerify,
      completed: req?.completed || false,
      completedAt: req?.completedAt || null,
      verifiedBy: req?.verifiedBy || null,
      verifiedAt: req?.verifiedAt || null,
      fileId: req?.fileId || null,
      notes: req?.notes || null,
    };
  });

  const { total, done } = getCertificationProgress(templates, requirements);

  return NextResponse.json({
    certification: {
      id: cert.id,
      status: cert.status,
      startedAt: cert.startedAt,
      completedAt: cert.completedAt,
    },
    requirements,
    total,
    done,
    studentName: session.displayName,
  });
});

// POST — mark a requirement as completed (self-report)
export const POST = withAuth(async (session, req: Request) => {
  const { requirementId, completed, fileId, notes } = await parseBody(req, certUpdateSchema);

  const result = await submitRequirement({ studentId: session.id, requirementId, completed, fileId, notes });
  if (!result.ok) {
    if (result.reason === "invalid") throw badRequest(result.message);
    throw notFound(result.reason === "file_not_found" ? "Attached file was not found" : "Requirement not found");
  }

  deferPerStudent(session.id, { surface: "certifications", effect: "syncStudentAlerts" }, () =>
    syncStudentAlerts(session.id),
  );

  return NextResponse.json({ ok: true });
});
