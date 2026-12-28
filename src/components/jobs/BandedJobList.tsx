"use client";

import { JobList, type ListJob } from "./JobList";
import type { JobTrackingUpdate } from "./JobCard";
import type { JobDrafts } from "./job-drafts";
import { groupJobsByBand } from "@/lib/job-board/job-band-groups";
import type { JobBand } from "@/lib/job-board/job-bands-response";

export type BandedJob = ListJob & { band?: JobBand | null };

interface BandedJobListProps {
  jobs: BandedJob[];
  drafts: JobDrafts;
  onSave: (jobId: string, updates?: JobTrackingUpdate) => void | Promise<void>;
  /** W4: "Not interested". Omitted while hiding is off. */
  onHide?: (jobId: string) => Promise<void>;
}

/**
 * Renders the full job list grouped into Core/Stretch/Wildcard/Other sections
 * (via the pure groupJobsByBand helper), each with a plain-language heading,
 * count, and explainer, reusing JobList per section. When no job carries a
 * band (no-personalization student), it renders exactly the flat JobList it
 * always has — no headings, no layout change.
 */
export function BandedJobList({ jobs, drafts, onSave, onHide }: BandedJobListProps) {
  const sections = groupJobsByBand(jobs);

  if (sections.length === 1 && sections[0].key === "ungrouped") {
    return <JobList jobs={jobs} drafts={drafts} onSave={onSave} onHide={onHide} />;
  }

  return (
    <div className="space-y-8">
      {sections
        .filter((section) => section.count > 0)
        .map((section) => (
          <section key={section.key} aria-labelledby={`job-band-${section.key}`}>
            <div className="mb-3">
              <h4
                id={`job-band-${section.key}`}
                className="text-base font-semibold text-[var(--ink-strong)]"
              >
                {section.label}{" "}
                <span className="font-normal text-[var(--ink-muted)]">({section.count})</span>
              </h4>
              {section.explainer && (
                <p className="mt-1 text-xs leading-5 text-[var(--ink-muted)]">
                  {section.explainer}
                </p>
              )}
            </div>
            <JobList jobs={[...section.jobs]} drafts={drafts} onSave={onSave} onHide={onHide} />
          </section>
        ))}
    </div>
  );
}
