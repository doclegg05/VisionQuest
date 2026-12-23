"use client";

import { useState, useEffect, useRef } from "react";
import CertificateDownload from "@/components/ui/CertificateDownload";
import { LoadFailed } from "@/components/ui/LoadFailed";
import { sendStudentAction } from "@/lib/teacher/student-action";

interface CertRequirement {
  id: string | null;
  templateId: string;
  label: string;
  description: string | null;
  url: string | null;
  required: boolean;
  needsFile: boolean;
  needsVerify: boolean;
  completed: boolean;
  completedAt: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  fileId: string | null;
  notes: string | null;
}

interface CertData {
  certification: { id: string; status: string; startedAt: string; completedAt: string | null } | null;
  requirements: CertRequirement[];
  total: number;
  done: number;
  studentName: string;
}

/** A change that failed, shown on the requirement it was for. The rest of the page stays. */
interface Failure {
  requirementId: string;
  text: string;
}

const NOT_UPLOADED = "Your file was not uploaded. Please try again.";

/** Why an upload failed. A 400 says what is wrong with the file; any other answer is not for the student. */
async function uploadFailure(res: Response): Promise<string> {
  const data = await res.json().catch(() => null);
  return res.status === 400 && typeof data?.error === "string" ? data.error : NOT_UPLOADED;
}

export default function CertTracker() {
  const [data, setData] = useState<CertData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<string | null>(null);

  useEffect(() => {
    fetchCert();
  }, []);

  async function fetchCert() {
    try {
      const res = await fetch("/api/certifications");
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      setData(await res.json());
      setLoadFailed(false);
    } catch (err) {
      console.error("Failed to load certification:", err instanceof Error ? err.message : "Unknown error");
      // Without this the page says no requirements have been set up.
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  /** Clears the message on one requirement when it is tried again. Another one's stays. */
  function clearFailure(requirementId: string) {
    setFailure((showing) => (showing?.requirementId === requirementId ? null : showing));
  }

  const labelOf = (requirementId: string) => data?.requirements.find((req) => req.id === requirementId)?.label;

  async function toggleRequirement(requirementId: string, completed: boolean) {
    setToggling(requirementId);
    clearFailure(requirementId);
    const result = await sendStudentAction({
      url: "/api/certifications",
      method: "POST",
      body: { requirementId, completed },
      failed: `"${labelOf(requirementId)}" was not ${completed ? "checked off" : "unchecked"}.`,
    });
    if (result.ok) void fetchCert();
    else setFailure({ requirementId, text: result.message });
    setToggling(null);
  }

  /** Uploads a file, then attaches it to the requirement. Returns what went wrong, or null. */
  async function sendFile(requirementId: string, file: File): Promise<string | null> {
    if (file.size > 10 * 1024 * 1024) return "File is too large. Maximum size is 10MB.";

    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", "certification");
    let fileId: string;
    try {
      const res = await fetch("/api/files", { method: "POST", body: formData });
      if (!res.ok) return await uploadFailure(res);
      fileId = (await res.json()).file.id;
    } catch (err) {
      console.error("Failed to upload file:", err instanceof Error ? err.message : "Unknown error");
      return NOT_UPLOADED;
    }

    const attached = await sendStudentAction({
      url: "/api/certifications",
      method: "POST",
      body: { requirementId, fileId },
      failed: `Your file was not attached to "${labelOf(requirementId)}".`,
    });
    return attached.ok ? null : attached.message;
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !uploadTarget) return;

    setUploading(uploadTarget);
    clearFailure(uploadTarget);
    const problem = await sendFile(uploadTarget, file);
    if (problem) setFailure({ requirementId: uploadTarget, text: problem });
    else void fetchCert();
    setUploading(null);
    setUploadTarget(null);
    // Emptied after a failure too, or picking the same file again would do nothing.
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function triggerUpload(requirementId: string) {
    setUploadTarget(requirementId);
    fileInputRef.current?.click();
  }

  if (loading) return <p className="text-sm text-[var(--ink-faint)]">Loading certification...</p>;

  if (loadFailed && !data) return (
    <div className="text-center py-12">
      <p role="alert" className="mb-4 text-[var(--badge-error-text)]">Failed to load. Please try again.</p>
      <button onClick={fetchCert} className="primary-button min-h-11 px-4 py-2 text-sm">
        Try Again
      </button>
    </div>
  );

  if (!data || data.requirements.length === 0) {
    return (
      <div className="theme-card rounded-xl p-8 text-center text-[var(--ink-faint)]">
        <p className="text-4xl mb-3">🏆</p>
        <p className="text-sm">No certification requirements have been set up yet.</p>
        <p className="text-xs mt-1">Your teacher will configure the Ready to Work certification.</p>
      </div>
    );
  }

  const pct = data.total > 0 ? Math.round((data.done / data.total) * 100) : 0;
  const isComplete = data.certification?.status === "completed";

  return (
    <div className="space-y-4">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        accept=".pdf,.jpg,.jpeg,.png"
        aria-label="Attach file"
        className="hidden"
      />

      {/* Only a reload after a change can fail with the list still on screen. */}
      {loadFailed && (
        <LoadFailed message="Your change was saved, but we could not load the new list." onRetry={fetchCert} />
      )}

      {/* Progress */}
      <div className="surface-section p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-[var(--ink-strong)]">SPOKES Ready to Work Certification</h3>
          {isComplete && (
            <span className="text-xs font-medium bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] px-2 py-1 rounded-full">
              Completed
            </span>
          )}
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-[var(--ink-muted)]">
            <span>{data.done} of {data.total} requirements</span>
            <span>{pct}%</span>
          </div>
          <div className="h-3 bg-[var(--surface-strong)] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isComplete
                  ? "bg-[var(--accent-green)]"
                  : "bg-[var(--accent-gold)]"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Requirements */}
      <div className="space-y-2">
        {data.requirements.map((req) => (
          <div
            key={req.templateId}
            className={[
              "bg-[var(--surface-raised)] rounded-xl border p-4",
              req.completed ? "border-[var(--badge-success-bg)]" : "border-[var(--border)]",
            ].join(" ")}
          >
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={req.completed}
                disabled={toggling === req.id || !req.id || (req.needsFile && !req.fileId && !req.completed)}
                onChange={() => req.id && toggleRequirement(req.id, !req.completed)}
                aria-label={req.label}
                className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-green)] focus:ring-[var(--accent-green)]"
              />
              <div className="flex-1 min-w-0">
                <p
                  className={["text-sm font-medium", req.completed ? "text-[var(--badge-success-text)]" : "text-[var(--ink-strong)]"].join(" ")}
                >
                  {req.label}
                  {req.required && <span className="ml-1 text-xs text-[var(--badge-error-text)] font-normal">*</span>}
                </p>
                {req.description && (
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">{req.description}</p>
                )}
                {req.url && (
                  <a
                    href={req.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 text-xs text-[var(--badge-info-text)] hover:underline mt-1"
                  >
                    Open lesson ↗
                  </a>
                )}

                {/* Status badges */}
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  {req.needsVerify && (
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      req.verifiedBy
                        ? "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)]"
                        : req.completed
                          ? "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)]"
                          : "bg-[var(--surface-soft)] text-[var(--ink-faint)]"
                    }`}>
                      {req.verifiedBy ? "Verified" : req.completed ? "Pending verification" : "Needs verification"}
                    </span>
                  )}
                  {req.needsFile && (
                    <>
                      {req.fileId ? (
                        <a
                          href={`/api/files/download?id=${req.fileId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center text-xs px-2 py-0.5 rounded-full bg-[var(--badge-info-bg)] text-[var(--badge-info-text)] hover:bg-[var(--badge-info-bg)]/70"
                        >
                          View file
                        </a>
                      ) : (
                        <button
                          onClick={() => req.id && triggerUpload(req.id)}
                          disabled={uploading === req.id}
                          className="inline-flex min-h-11 items-center text-xs px-2 py-0.5 rounded-full bg-[var(--surface-soft)] text-[var(--ink-muted)] hover:bg-[var(--surface-interactive)]"
                        >
                          {uploading === req.id ? "Uploading..." : "Attach file"}
                        </button>
                      )}
                    </>
                  )}
                </div>
                {req.needsFile && !req.fileId && !req.completed && (
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">
                    Attach the required file before marking this item complete.
                  </p>
                )}
                {failure?.requirementId === req.id && (
                  <p role="alert" className="mt-2 text-sm text-[var(--badge-error-text)]">{failure.text}</p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {isComplete && (
        <div className="bg-[var(--badge-success-bg)] border border-[var(--badge-success-bg)] rounded-xl p-4 text-center space-y-3">
          <p className="text-2xl mb-1">🎉🏆</p>
          <p className="text-sm font-medium text-[var(--badge-success-text)]">
            Congratulations! You&apos;ve completed all certification requirements!
          </p>
          <CertificateDownload
            studentName={data.studentName}
            certificateType="Ready to Work"
            dateEarned={data.certification?.completedAt || new Date().toISOString()}
          />
        </div>
      )}
    </div>
  );
}
