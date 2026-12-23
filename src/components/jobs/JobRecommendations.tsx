"use client";

import { JobCard } from "./JobCard";
import type { JobTrackingUpdate } from "./JobCard";
import type { JobDrafts } from "./job-drafts";
import type { JobMatchReason, JobWorkMode, SavedJobStatus } from "@/lib/job-board/types";

interface RecommendedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: JobWorkMode;
  salary: string | null;
  matchScore: number;
  matchLabel: "Strong match" | "Good match" | null;
  clusters: string[];
  skillOverlap?: string[];
  matchReasons?: JobMatchReason[];
  savedStatus: SavedJobStatus | null;
  savedNotes?: string | null;
  savedAppliedAt?: string | null;
  url: string;
  postedAt?: string | null;
  createdAt?: string | null;
  source?: string | null;
}

interface JobRecommendationsProps {
  jobs: RecommendedJob[];
  drafts: JobDrafts;
  onSave: (jobId: string, updates?: JobTrackingUpdate) => void | Promise<void>;
  /** W4: "Not interested". Omitted while hiding is off. */
  onHide?: (jobId: string) => Promise<void>;
}

export function JobRecommendations({ jobs, drafts, onSave, onHide }: JobRecommendationsProps) {
  // Only show jobs with score >= 50
  const recommended = jobs.filter((j) => j.matchScore >= 50);

  if (recommended.length === 0) return null;

  return (
    <section>
      <h2 className="text-lg font-semibold text-[var(--ink-strong)] mb-3">
        Recommended for You
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {recommended.slice(0, 6).map((job) => (
          <div key={job.id} className="border-l-4 border-[var(--primary)] rounded-xl">
            <JobCard {...job} drafts={drafts} onSave={onSave} onHide={onHide} />
          </div>
        ))}
      </div>
    </section>
  );
}
