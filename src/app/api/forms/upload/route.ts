import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { uploadFile, generateStorageKey, validateFile } from "@/lib/storage";
import { FORMS } from "@/lib/spokes/forms";
import { validateUploadContent } from "@/lib/file-security";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { withAuth, forbidden, isStaffRole, type Session } from "@/lib/api-error";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import { syncStudentAlerts } from "@/lib/advising";
import { deferPerStudent } from "@/lib/after-response";
import { safeUploadName } from "@/lib/upload-name";
import { OPEN_DURING_ORIENTATION } from "@/lib/orientation-gate";
import { assertFormOpenDuringOrientation } from "@/lib/orientation-gate-forms";

async function resolveTargetStudentId(session: Session, requestedStudentId?: string | null) {
  const targetStudentId = requestedStudentId?.trim() || session.id;

  if (targetStudentId !== session.id) {
    if (!isStaffRole(session.role)) {
      throw forbidden();
    }

    await assertStaffCanManageStudent(session, targetStudentId);
  }

  return targetStudentId;
}

export const POST = withAuth(async (session, req: NextRequest) => {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const formId = formData.get("formId") as string | null;
    const requestedStudentId = formData.get("studentId") as string | null;

    if (!(file instanceof File) || typeof formId !== "string" || !formId
      || (requestedStudentId !== null && typeof requestedStudentId !== "string")) {
      return NextResponse.json({ error: "File and formId are required." }, { status: 400 });
    }
    // FS10: while orientation is locked, only orientation's forms.
    assertFormOpenDuringOrientation(session, formId);

    const targetStudentId = await resolveTargetStudentId(session, requestedStudentId);

    // Validate formId exists in FORMS
    const formDef = FORMS.find(f => f.id === formId);
    if (!formDef) {
      return NextResponse.json({ error: "Invalid form ID." }, { status: 400 });
    }
    if (!formDef.acceptsSubmission) {
      return NextResponse.json(
        { error: "This form does not accept student uploads." },
        { status: 400 },
      );
    }

    // Validate file
    const validationError = validateFile({ size: file.size, type: file.type });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const contentError = validateUploadContent(buffer, file.type);
    if (contentError) return NextResponse.json({ error: contentError }, { status: 400 });
    // `File.name` is student-controlled and undici preserves it verbatim, so
    // the stored name must be a name and not a path — the retention archive
    // turns this column into a ZIP entry path.
    const filename = safeUploadName(file.name);
    const storageKey = generateStorageKey(targetStudentId, filename);

    // Upload to storage
    await uploadFile(storageKey, buffer, file.type);

    // Create FileUpload record
    const fileRecord = await prisma.fileUpload.create({
      data: {
        studentId: targetStudentId,
        filename,
        mimeType: file.type,
        sizeBytes: file.size,
        storageKey,
        category: "orientation",
      },
    });

    // Upsert FormSubmission (allows re-upload)
    const submission = await prisma.formSubmission.upsert({
      where: {
        studentId_formId: { studentId: targetStudentId, formId },
      },
      create: {
        studentId: targetStudentId,
        formId,
        fileId: fileRecord.id,
        status: "pending",
      },
      update: {
        fileId: fileRecord.id,
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
        notes: null,
      },
    });

    if (isStaffRole(session.role)) {
      // Staff upload: the instructor's queue must be fresh on their next fetch.
      // eslint-disable-next-line no-restricted-syntax -- staff path awaits the sync on purpose
      await syncStudentAlerts(targetStudentId);
    } else {
      // The student's upload is saved; the queue bookkeeping runs after the
      // response (src/lib/after-response.ts).
      deferPerStudent(targetStudentId, { surface: "forms/upload", effect: "syncStudentAlerts" }, () =>
        syncStudentAlerts(targetStudentId),
      );
    }

    return NextResponse.json({ submission, fileId: fileRecord.id });
  } catch (error) {
    if (error instanceof Error && error.name === "ApiError") throw error;
    logger.error("Form upload error", { error: errorForLog(error) });
    return NextResponse.json({ error: "Upload failed." }, { status: 500 });
  }
}, OPEN_DURING_ORIENTATION);
