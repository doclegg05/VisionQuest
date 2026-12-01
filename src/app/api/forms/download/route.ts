import { NextResponse } from "next/server";
import { detectedFileType } from "@/lib/file-security";
import { withAuth } from "@/lib/api-error";
import { OPEN_DURING_ORIENTATION } from "@/lib/orientation-gate";
import { assertFormOpenDuringOrientation } from "@/lib/orientation-gate-forms";
import { downloadFile, getPresignedDownloadUrl, storageObjectExists } from "@/lib/storage";
import { canViewForm, FORMS, getFormById } from "@/lib/spokes/forms";

// Open while orientation waits for approval: the orientation forms download from here.
export const GET = withAuth(async (session, req: Request) => {

  const { searchParams } = new URL(req.url);
  const formId = searchParams.get("formId");
  const fileName = searchParams.get("file");
  const mode = searchParams.get("mode") === "download" ? "download" : "view";

  let form = formId ? getFormById(formId) : undefined;
  if (!form && fileName) {
    const safeName = fileName.replace(/\.\./g, "").replace(/[/\\]/g, "");
    if (!safeName) {
      return NextResponse.json({ error: "Invalid file name" }, { status: 400 });
    }

    form = FORMS.find(
      (candidate) =>
        candidate.fileName === fileName
        || candidate.storageKey?.split("/").pop() === safeName,
    );
  }

  if (!formId && !fileName) {
    return NextResponse.json({ error: "formId or file is required" }, { status: 400 });
  }

  if (!form) {
    return NextResponse.json(
      {
        error: "File not found",
        message: "This document is not registered in VisionQuest.",
      },
      { status: 404 },
    );
  }

  // FS10: while orientation is locked, only orientation's forms.
  assertFormOpenDuringOrientation(session, form.id);

  if (!canViewForm(form, session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!form.storageKey) {
    return NextResponse.json(
      {
        error: "File not found",
        message:
          "This form is not connected to a digital PDF yet. Your instructor can still collect a paper copy.",
      },
      { status: 404 },
    );
  }

  const safeDisplayName = (form.fileName || form.title)
    .replace(/[^a-zA-Z0-9._\- ]/g, "_")
    .slice(0, 200);
  const disposition = mode === "download"
    ? `attachment; filename="${safeDisplayName}"`
    : `inline; filename="${safeDisplayName}"`;

  const presigned = await getPresignedDownloadUrl(form.storageKey, {
    contentDisposition: disposition,
    contentType: "application/pdf",
  });
  if (presigned) {
    // Redirect only when the object is actually in the bucket — a presigned
    // URL for a missing object 302s the browser into the storage provider's
    // raw 404, skipping the bundled-PDF fallback in downloadFile() below.
    let objectExists = false;
    try {
      objectExists = await storageObjectExists(form.storageKey);
    } catch {
      // HeadObject failed (config/network) — fall through to downloadFile.
    }
    if (objectExists) return NextResponse.redirect(presigned, 302);
  }

  const result = await downloadFile(form.storageKey);
  if (!result) {
    return NextResponse.json(
      {
        error: "File not found",
        message:
          "This document has not been uploaded yet. Ask your instructor to upload the file.",
      },
      { status: 404 },
    );
  }

  return new NextResponse(new Uint8Array(result.buffer), {
    headers: {
      "Content-Type": detectedFileType(result.buffer) || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": disposition,
      "Cache-Control": "private, max-age=3600",
    },
  });
}, OPEN_DURING_ORIENTATION);
