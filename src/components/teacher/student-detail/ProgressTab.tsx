import type {
  StudentData,
  PublicCredentialPageData,
} from "./types";
import { MemoryInspectorPanel } from "./MemoryInspectorPanel";
import { SageActivityPanel } from "./SageActivityPanel";
import { OrientationApprovalPanel } from "./OrientationApprovalPanel";
import type { ApprovalMode } from "./useOrientationApproval";
import {
  applicationStatusLabel,
  eventRegistrationStatusLabel,
} from "@/lib/status-labels";

interface ProgressTabProps {
  data: StudentData;
  dateFormatter: Intl.DateTimeFormat;
  /** Certification verification callback */
  verifying: string | null;
  /** `label` names the step in the confirm shown before a verification is removed. */
  onVerify: (requirementId: string, verified: boolean, label: string) => void;
  /** Certification outcome verification (P1-4) */
  certOutcomeVerifying: boolean;
  onCertOutcomeVerify: (certificationId: string) => void;
  /**
   * Application outcome verification (P1-4). The API has existed since P1-4
   * shipped; this is its first UI. Grant reports split verified placements
   * from student claims, so an unverified application is a placement nobody
   * can count.
   */
  applicationVerifying: string | null;
  onApplicationVerify: (applicationId: string) => void;
  /** Orientation honor-system verification (P1-1) */
  orientationVerifying: string | null;
  onOrientationVerify: (itemId: string, decision: "confirm" | "decline") => void;
  /** FS10: the approve request is running. */
  orientationApproving: boolean;
  /** FS10: the instructor approved during this visit. */
  orientationApprovedThisVisit: boolean;
  onOrientationApprove: (mode: ApprovalMode) => void;
  /** Conversations show-all toggle */
  showAllConversations: boolean;
  onShowAllConversations: () => void;
}

/** A done or not done mark. The symbol is hidden from screen readers, which hear the words. */
function DoneMark({ done }: { done: boolean }) {
  return (
    <>
      <span aria-hidden="true" className={done ? "text-[var(--badge-success-text)]" : "text-[var(--ink-faint)]"}>
        {done ? "\u2713" : "\u25CB"}
      </span>
      <span className="sr-only">{done ? "Done" : "Not done"}</span>
    </>
  );
}

export default function ProgressTab({
  data,
  dateFormatter,
  verifying,
  onVerify,
  certOutcomeVerifying,
  onCertOutcomeVerify,
  applicationVerifying,
  onApplicationVerify,
  orientationVerifying,
  onOrientationVerify,
  orientationApproving,
  orientationApprovedThisVisit,
  onOrientationApprove,
  showAllConversations,
  onShowAllConversations,
}: ProgressTabProps) {
  const {
    orientation,
    certification,
    publicCredentialPage,
    applications,
    eventRegistrations,
    portfolio,
    hasResume,
    files,
    conversations,
  } = data;

  const orientDone = orientation.progress.filter((progressItem) => progressItem.completed).length;
  const orientTotal = orientation.items.length;
  const certDone = certification.cert
    ? certification.cert.requirements.filter((requirement) => requirement.completed).length
    : 0;
  const activeApplications = applications.filter((application) =>
    ["applied", "interviewing", "offer"].includes(application.status)
  );
  const activeEventRegistrations = eventRegistrations.filter(
    (registration) => registration.status === "registered"
  );

  return (
    <div className="space-y-6">
      {/* Orientation */}
      <div id="orientation-review" className="theme-card rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[var(--ink-strong)] mb-3">
          Orientation ({orientDone}/{orientTotal})
        </h3>
        {orientTotal === 0 ? (
          <p className="text-sm text-[var(--ink-faint)]">No orientation items configured.</p>
        ) : (
          <div className="space-y-1">
            {orientation.items.map((item) => {
              const progressItem = orientation.progress.find((progress) => progress.itemId === item.id);
              const pendingVerification =
                !progressItem?.completed && progressItem?.verificationStatus === "pending";
              const declined =
                !progressItem?.completed && progressItem?.verificationStatus === "declined";
              const busy = orientationVerifying === item.id;
              return (
                <div key={item.id} className="flex items-center gap-2 text-sm flex-wrap">
                  <DoneMark done={Boolean(progressItem?.completed)} />
                  <span className={progressItem?.completed ? "text-[var(--ink-strong)]" : "text-[var(--ink-muted)]"}>
                    {item.label}
                  </span>
                  {item.required && !progressItem?.completed && (
                    <span className="text-xs bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] px-1.5 py-0.5 rounded">Required</span>
                  )}
                  {pendingVerification && (
                    <>
                      <span className="text-xs bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] px-1.5 py-0.5 rounded">
                        Student says done
                      </span>
                      <button
                        onClick={() => onOrientationVerify(item.id, "confirm")}
                        disabled={busy}
                        aria-label={`Confirm orientation step: ${item.label}`}
                        className="inline-flex items-center text-xs px-2.5 py-1 rounded-lg bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] hover:ring-1 hover:ring-current transition-colors disabled:opacity-50 pointer-coarse:min-h-11"
                      >
                        {busy ? "..." : "Confirm"}
                      </button>
                      <button
                        onClick={() => onOrientationVerify(item.id, "decline")}
                        disabled={busy}
                        aria-label={`Send back orientation step: ${item.label}`}
                        className="inline-flex items-center text-xs px-2.5 py-1 rounded-lg bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] hover:ring-1 hover:ring-current transition-colors disabled:opacity-50 pointer-coarse:min-h-11"
                      >
                        {busy ? "..." : "Send back"}
                      </button>
                    </>
                  )}
                  {declined && (
                    <span className="text-xs bg-[var(--surface-interactive)] text-[var(--ink-muted)] px-1.5 py-0.5 rounded">
                      Sent back to student
                    </span>
                  )}
                  {progressItem?.completed && progressItem.verificationStatus === "verified" && progressItem.verifiedAt && (
                    <span className="text-xs text-[var(--ink-faint)]">
                      Verified {new Date(progressItem.verifiedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <OrientationApprovalPanel
          items={orientation.items}
          progress={orientation.progress}
          approval={orientation.approval}
          canApprove={orientation.canApprove}
          cannotApproveReason={orientation.cannotApproveReason}
          approving={orientationApproving}
          approvedThisVisit={orientationApprovedThisVisit}
          onApprove={onOrientationApprove}
        />
      </div>

      {/* Certification */}
      <div id="certification-review" className="theme-card rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[var(--ink-strong)] mb-3">
          Ready to Work Certification ({certDone}/{certification.templates.length})
          {certification.cert?.status === "completed" && (
            <span className="ml-2 text-xs bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] px-2 py-0.5 rounded-full">Completed</span>
          )}
        </h3>
        {/* P1-4: cert-level outcome verification — self-reported progress
            stays flagged until an instructor verifies it, mirroring the
            orientation honor-system verify above. */}
        {certification.cert?.verificationStatus === "self_reported" && (
          <div className="mb-3 flex items-center gap-2 flex-wrap">
            <span className="text-xs bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] px-1.5 py-0.5 rounded">
              Self-reported progress: verify
            </span>
            <button
              onClick={() => certification.cert && onCertOutcomeVerify(certification.cert.id)}
              disabled={certOutcomeVerifying}
              aria-label="Verify Ready to Work certification progress"
              className="inline-flex items-center text-xs px-2.5 py-1 rounded-lg bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] hover:ring-1 hover:ring-current transition-colors disabled:opacity-50 pointer-coarse:min-h-11"
            >
              {certOutcomeVerifying ? "..." : "Verify"}
            </button>
          </div>
        )}
        {certification.cert?.verificationStatus === "verified" && certification.cert.verifiedAt && (
          <p className="mb-3 text-xs text-[var(--ink-faint)]">
            Outcome verified {new Date(certification.cert.verifiedAt).toLocaleDateString()}
          </p>
        )}
        {!certification.cert ? (
          <p className="text-sm text-[var(--ink-faint)]">Student hasn&apos;t started certification yet.</p>
        ) : (
          <div className="space-y-2">
            {certification.templates.map((template) => {
              const requirement = certification.cert?.requirements.find((item) => item.templateId === template.id);
              return (
                <div key={template.id} className="theme-input rounded-lg p-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <DoneMark done={Boolean(requirement?.completed)} />
                      <span className="text-sm text-[var(--ink-strong)]">{template.label}</span>
                      {template.required && (
                        <span className="text-xs bg-[var(--badge-info-bg)] text-[var(--badge-info-text)] px-1.5 py-0.5 rounded">Required</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {requirement?.fileId && (
                        <a
                          href={`/api/files/download?id=${requirement.fileId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-xs text-[var(--badge-info-text)] hover:text-[var(--ink-strong)] pointer-coarse:min-h-11"
                        >
                          {"\uD83D\uDCCE"} View file
                        </a>
                      )}

                      {template.needsVerify && requirement?.completed && (
                        <button
                          onClick={() => onVerify(requirement.id, !requirement.verifiedBy, template.label)}
                          disabled={verifying === requirement.id}
                          className={`inline-flex items-center text-xs px-3 py-1 rounded-lg transition-colors pointer-coarse:min-h-11 ${
                            requirement.verifiedBy
                              ? "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] hover:bg-[var(--badge-error-bg)] hover:text-[var(--badge-error-text)]"
                              : "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] hover:bg-[var(--badge-success-bg)] hover:text-[var(--badge-success-text)]"
                          }`}
                        >
                          {verifying === requirement.id
                            ? "..."
                            : requirement.verifiedBy
                              ? "\u2713 Verified"
                              : "Verify"}
                        </button>
                      )}
                    </div>
                  </div>

                  {requirement?.verifiedAt && (
                    <p className="text-xs text-[var(--ink-faint)] mt-1 ml-6">
                      Verified {new Date(requirement.verifiedAt).toLocaleDateString()}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <PublicCredentialBanner publicCredentialPage={publicCredentialPage} />
      </div>

      {/* Career Progress */}
      <div id="career-progress" className="theme-card rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[var(--ink-strong)] mb-3">
          Career Progress ({activeApplications.length} active apps {"\u2022"} {activeEventRegistrations.length} event registrations)
        </h3>

        <div className="grid gap-6 xl:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--ink-faint)]">Applications</p>
            {applications.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--ink-faint)]">No tracked applications yet.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {applications.slice(0, 6).map((application) => (
                  <div key={application.id} className="theme-card-subtle rounded-lg p-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <p className="text-sm font-semibold text-[var(--ink-strong)]">{application.opportunity.title}</p>
                        <p className="mt-1 text-sm text-[var(--ink-muted)]">
                          {application.opportunity.company} {"\u2022"} {application.opportunity.type}
                        </p>
                      </div>
                      <span className="rounded-full border border-[var(--badge-info-bg)] bg-[var(--badge-info-bg)] px-2.5 py-1 text-sm font-semibold text-[var(--badge-info-text)]">
                        Status: {applicationStatusLabel(application.status)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[var(--ink-faint)]">
                      Updated {dateFormatter.format(new Date(application.updatedAt))}
                    </p>
                    {application.verificationStatus === "verified" ? (
                      <p className="mt-2 text-xs text-[var(--badge-success-text)]">Outcome verified</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-xs bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] px-1.5 py-0.5 rounded">
                          {application.verificationStatus === "self_reported"
                            ? "Student reported: verify"
                            : "Not verified"}
                        </span>
                        <button
                          type="button"
                          onClick={() => onApplicationVerify(application.id)}
                          disabled={applicationVerifying === application.id}
                          aria-label={`Verify application for ${application.opportunity.title} at ${application.opportunity.company}`}
                          className="min-h-[44px] text-xs px-2.5 py-1 rounded-lg bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] hover:ring-1 hover:ring-current transition-colors disabled:opacity-50"
                        >
                          {applicationVerifying === application.id ? "..." : "Verify"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--ink-faint)]">Event engagement</p>
            {eventRegistrations.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--ink-faint)]">No event registrations yet.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {eventRegistrations.slice(0, 6).map((registration) => (
                  <div key={registration.id} className="theme-card-subtle rounded-lg p-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <p className="text-sm font-semibold text-[var(--ink-strong)]">{registration.event.title}</p>
                        <p className="mt-1 text-sm text-[var(--ink-muted)]">
                          {dateFormatter.format(new Date(registration.event.startsAt))}
                        </p>
                      </div>
                      <span className="rounded-full border border-[var(--badge-info-bg)] bg-[var(--badge-info-bg)] px-2.5 py-1 text-sm font-semibold text-[var(--badge-info-text)]">
                        Status: {eventRegistrationStatusLabel(registration.status)}
                      </span>
                    </div>
                    {registration.event.location ? (
                      <p className="mt-2 text-xs text-[var(--ink-faint)]">{registration.event.location}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Portfolio */}
      <div className="theme-card rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[var(--ink-strong)] mb-3">
          Portfolio ({portfolio.length} items)
          {hasResume && <span className="ml-2 text-xs bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] px-2 py-0.5 rounded-full">Resume built</span>}
        </h3>
        {portfolio.length === 0 ? (
          <p className="text-sm text-[var(--ink-faint)]">No portfolio items yet.</p>
        ) : (
          <div className="space-y-1">
            {portfolio.map((item) => (
              <div key={item.id} className="flex items-center gap-2 text-sm">
                <span className="text-xs text-[var(--ink-faint)] capitalize bg-[var(--surface-interactive)] px-1.5 py-0.5 rounded">
                  {item.type}
                </span>
                <span className="text-[var(--ink-strong)]">{item.title}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Files */}
      <div className="theme-card rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[var(--ink-strong)] mb-3">Files ({files.length})</h3>
        {files.length === 0 ? (
          <p className="text-sm text-[var(--ink-faint)]">No files uploaded.</p>
        ) : (
          <div className="space-y-1">
            {files.map((file) => (
              <div key={file.id} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--ink-faint)] capitalize bg-[var(--surface-interactive)] px-1.5 py-0.5 rounded">
                    {file.category}
                  </span>
                  <a
                    href={`/api/files/download?id=${file.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-[var(--badge-info-text)] hover:text-[var(--ink-strong)] pointer-coarse:min-h-11"
                  >
                    {file.filename}
                  </a>
                </div>
                <span className="text-xs text-[var(--ink-faint)]">
                  {new Date(file.uploadedAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Conversations */}
      <div className="theme-card rounded-xl p-5">
        <h3 className="text-sm font-semibold text-[var(--ink-strong)] mb-3">
          Conversations ({conversations.length})
        </h3>
        {conversations.length === 0 ? (
          <p className="text-sm text-[var(--ink-faint)]">No conversations yet.</p>
        ) : (
          <div className="space-y-2">
            {(showAllConversations ? conversations : conversations.slice(0, 20)).map((conv) => (
              <div key={conv.id} className="surface-section p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">{conv.module === "goal" ? "\uD83C\uDFAF" : "\uD83D\uDCAC"}</span>
                      <p className="text-sm font-semibold text-[var(--ink-strong)]">
                        {conv.title || `${conv.stage} conversation`}
                      </p>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <span className="rounded-full bg-[rgba(0,123,175,0.1)] px-2 py-0.5 text-xs font-semibold text-info">
                        {conv.stage}
                      </span>
                      <span className="text-xs text-[var(--ink-muted)]">
                        {conv.messageCount} messages ({conv.userMessageCount} from student)
                      </span>
                    </div>
                    {conv.lastMessagePreview && (
                      <p className="mt-2 text-xs text-[var(--ink-muted)] line-clamp-2">&ldquo;{conv.lastMessagePreview}&rdquo;</p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-[var(--ink-muted)]">
                    {new Date(conv.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
            {!showAllConversations && conversations.length > 20 && (
              <button
                onClick={onShowAllConversations}
                className="flex w-full items-center justify-center text-xs text-success hover:text-[var(--ink-strong)] hover:underline py-2 pointer-coarse:min-h-11"
              >
                Show all {conversations.length} conversations
              </button>
            )}
          </div>
        )}
      </div>

      <MemoryInspectorPanel studentId={data.student.id} />
      <SageActivityPanel studentId={data.student.id} />
    </div>
  );
}

function PublicCredentialBanner({
  publicCredentialPage,
}: {
  publicCredentialPage: PublicCredentialPageData | null;
}) {
  return (
    <div className="mt-4 rounded-lg border border-[rgba(0,123,175,0.14)] bg-[rgba(0,123,175,0.07)] p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-info">
        Public credential
      </p>
      <p className="mt-2 text-sm text-[var(--ink-strong)]">
        {publicCredentialPage?.isPublic
          ? "This student's credential page is live and shareable."
          : "No public credential page is live yet."}
      </p>
      {publicCredentialPage?.isPublic ? (
        <a
          href={`/credentials/${publicCredentialPage.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center text-sm font-semibold text-success hover:text-[var(--ink-strong)] hover:underline pointer-coarse:min-h-11"
        >
          Open public credential {"\u2192"}
        </a>
      ) : null}
    </div>
  );
}
