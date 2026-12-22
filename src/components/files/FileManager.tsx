"use client";

import { useState, useEffect, useId, useRef } from "react";
import AskSageLink from "@/components/sage/AskSageLink";
import { useConfirm } from "@/components/ui/useConfirm";

interface FileRecord {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  uploadedAt: string;
}

const LOAD_FAILED = "Failed to load. Please try again.";
const DELETE_FAILED = "We couldn't delete this file. Please try again.";

const CATEGORY_LABELS: Record<string, string> = {
  general: "General",
  certification: "Certification",
  portfolio: "Portfolio",
  orientation: "Orientation",
  resume: "Resume",
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIcon(mimeType: string): string {
  if (mimeType === "application/pdf") return "📄";
  if (mimeType.startsWith("image/")) return "🖼️";
  return "📎";
}

export default function FileManager() {
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteFailedId, setDeleteFailedId] = useState<string | null>(null);
  const categoryId = useId();
  const [category, setCategory] = useState("general");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    fetchFiles();
  }, []);

  async function fetchFiles() {
    try {
      const res = await fetch("/api/files");
      if (res.ok) {
        const data = await res.json();
        setFiles(data.files || []);
        setError(null);
      } else {
        // Without this the page shows its empty state, as if the student's files were gone.
        setError(LOAD_FAILED);
      }
    } catch (err) {
      console.error("Failed to load files:", err instanceof Error ? err.message : "Unknown error");
      setError(LOAD_FAILED);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("File is too large. Maximum size is 10MB.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", category);

      const res = await fetch("/api/files", { method: "POST", body: formData });
      if (res.ok) {
        fetchFiles();
      } else {
        const err = await res.json();
        setUploadError(err.error || "Upload failed. Please try again.");
      }
    } catch (err) {
      console.error("Upload failed:", err instanceof Error ? err.message : "Unknown error");
      setUploadError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete(id: string, filename: string) {
    if (!(await confirm({ title: `Delete "${filename}"?`, confirmLabel: "Delete" }))) return;

    setDeleteFailedId(null);
    try {
      const res = await fetch("/api/files", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      // 404: it is already gone, deleted in another tab, so the list only needs a refresh.
      if (res.ok || res.status === 404) fetchFiles();
      else setDeleteFailedId(id);
    } catch (err) {
      console.error("Delete failed:", err instanceof Error ? err.message : "Unknown error");
      setDeleteFailedId(id);
    }
  }

  if (loading) return <p className="text-sm text-[var(--ink-muted)]">Loading files...</p>;

  if (error) return (
    <div className="surface-section px-6 py-10 text-center">
      <p role="alert" className="mb-4 text-sm text-[var(--badge-error-text)]">{error}</p>
      <button onClick={fetchFiles} className="primary-button min-h-11 px-4 py-2 text-sm">
        Try Again
      </button>
    </div>
  );

  // Group files by category
  const grouped: Record<string, FileRecord[]> = {};
  for (const file of files) {
    const cat = file.category || "general";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(file);
  }

  return (
    <div className="space-y-6">
      {/* Upload section */}
      <div className="surface-section p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-semibold text-[var(--ink-strong)]">Upload a File</h3>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor={categoryId} className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">Category</label>
            <select
              id={categoryId}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="select-field w-full px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)]"
            >
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleUpload}
              accept=".pdf,.jpg,.jpeg,.png,.gif"
              aria-label="File to upload"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              type="button"
              className="primary-button min-h-11 w-full px-4 py-2.5 text-sm disabled:opacity-50 sm:w-auto"
            >
              {uploading ? "Uploading..." : "Choose File"}
            </button>
          </div>
        </div>
        {uploadError && (
          <p role="alert" className="mt-2 text-xs text-[var(--badge-error-text)]">{uploadError}</p>
        )}
        <p className="mt-2 text-xs text-[var(--ink-muted)]">PDF, JPG, PNG, or GIF. Max 10MB.</p>
      </div>

      {/* File list */}
      {files.length === 0 ? (
        <div className="surface-section px-5 py-10 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            File starter
          </p>
          <h3 className="mt-2 font-display text-2xl text-[var(--ink-strong)]">Upload One Useful File</h3>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[var(--ink-muted)]">
            Good first files include a resume, certificate, program form, ID document, or work sample.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="primary-button min-h-11 px-4 py-2.5 text-sm disabled:opacity-50"
            >
              {uploading ? "Uploading..." : "Choose a file"}
            </button>
            <AskSageLink
              prompt="Help me decide which file I should upload first for my goals, portfolio, certifications, or program paperwork."
              label="Ask Sage what to upload"
            />
          </div>
        </div>
      ) : (
        Object.entries(grouped).map(([cat, catFiles]) => (
          <div key={cat}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              {CATEGORY_LABELS[cat] || cat} ({catFiles.length})
            </h3>
            <div className="space-y-2">
              {catFiles.map((file) => (
                <div key={file.id} className="surface-section p-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[var(--surface-muted)] text-lg">
                        {fileIcon(file.mimeType)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-all text-sm font-medium leading-5 text-[var(--ink-strong)]">{file.filename}</p>
                        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
                        {formatFileSize(file.sizeBytes)} &middot;{" "}
                        {new Date(file.uploadedAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <a
                        href={`/api/files/download?id=${file.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-info transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        View
                      </a>
                      <button
                        onClick={() => handleDelete(file.id, file.filename)}
                        className="inline-flex min-h-11 items-center rounded-full border border-[var(--badge-error-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--badge-error-text)] transition-colors hover:bg-[var(--badge-error-bg)]"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {deleteFailedId === file.id && (
                    <p role="alert" className="mt-2 text-xs text-[var(--badge-error-text)]">{DELETE_FAILED}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}
      {confirmDialog}
    </div>
  );
}
