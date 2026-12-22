import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { downloadFile } from "@/lib/storage";
import { detectedFileType, safeDownloadFilename } from "@/lib/file-security";
import { rateLimit } from "@/lib/rate-limit";
import {
  withAuth,
  badRequest,
  notFound,
  rateLimited,
  isStaffRole,
} from "@/lib/api-error";
import { awardEvent } from "@/lib/progression/events";
import { recordDocumentView } from "@/lib/progression/engine";

/**
 * GET /api/documents/download?id=<docId>&mode=view|download
 *
 * Downloads or views a ProgramDocument by ID.
 * - mode=view  (default) → Content-Disposition: inline  (opens in browser, printable)
 * - mode=download        → Content-Disposition: attachment (forces save dialog)
 *
 * Audience check is enforced by RLS (`program_document_read` policy) —
 * students can't read TEACHER-only rows even by ID. `withAuth` wires the
 * session into `app.current_role` / `app.user_id` before Prisma runs.
 */
export const GET = withAuth(async (session, req: Request) => {
  // 30 downloads per minute per user
  const rl = await rateLimit(`docs-dl:${session.id}`, 30, 60 * 1000);
  if (!rl.success) throw rateLimited();

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const mode = searchParams.get("mode") || "view";

  if (!id) throw badRequest("id is required");

  const doc = await prisma.programDocument.findUnique({
    where: { id },
    select: {
      storageKey: true,
      title: true,
      mimeType: true,
      audience: true,
      isActive: true,
    },
  });

  // Uniform 404 for missing, inactive, or unauthorized docs (no IDOR oracle)
  if (!doc || !doc.isActive) throw notFound("Document not found");
  if (!isStaffRole(session.role) && doc.audience === "TEACHER") {
    throw notFound("Document not found");
  }

  // Derive a safe filename from the title + original extension
  const lastSegment = doc.storageKey.split("/").pop() ?? "";
  const ext = lastSegment.includes(".") ? lastSegment.split(".").pop()! : "pdf";
  const safeTitle = doc.title.replace(/[^a-zA-Z0-9._\- ]/g, "_").replace(/"+/g, "").replace(/\.+$/, "").slice(0, 200);
  const filename = safeDownloadFilename(`${safeTitle}.${ext}`);

  const disposition = mode === "download"
    ? `attachment; filename="${filename}"`
    : `inline; filename="${filename}"`;

  // Track document view for students (fire-and-forget)
  if (!isStaffRole(session.role)) {
    awardEvent({
      studentId: session.id,
      eventType: "document_view",
      sourceType: "document",
      sourceId: id,
      xp: 3,
      mutate: (state) => recordDocumentView(state, id),
      rethrowOnFailure: false,
    }).catch(() => {});
  }

  // Stream from our own origin for both view (iframe needs same-origin to
  // clear frame-src CSP) and download (presigned redirects started failing
  // post-Slice-C; same-origin streaming is robust and avoids depending on
  // Supabase's outbound CSP/X-Frame-Options). For typical program-document
  // PDFs (<5MB) the extra Render bandwidth is negligible. `downloadFile`
  // transparently falls back to local disk / bundled content when Supabase
  // Storage isn't configured, matching the prior behavior.
  const result = await downloadFile(doc.storageKey);
  if (!result) {
    throw notFound("File not found in storage. Contact your instructor.");
  }

  return new NextResponse(new Uint8Array(result.buffer), {
    headers: {
      "Content-Type": detectedFileType(result.buffer) || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": disposition,
      "Cache-Control": "private, max-age=3600",
    },
  });
});
