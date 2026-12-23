"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, BookmarkSimple, MagnifyingGlass } from "@phosphor-icons/react";
import EventsHub from "@/components/career/EventsHub";
import OpportunitiesHub from "@/components/career/OpportunitiesHub";
import { JobFilters, type JobProximityFilter } from "@/components/jobs/JobFilters";
import { BandedJobList } from "@/components/jobs/BandedJobList";
import { JobRecommendations } from "@/components/jobs/JobRecommendations";
import { HiddenJobsPanel, useHiddenJobs } from "@/components/jobs/HiddenJobsPanel";
import type { JobTrackingUpdate } from "@/components/jobs/JobCard";
import { createJobDrafts } from "@/components/jobs/job-drafts";
import { describeSaveError, SaveJobError } from "@/lib/job-board/save-error";
import AskSageLink from "@/components/sage/AskSageLink";
import type { JobMatchReason, JobWorkMode, SavedJobStatus } from "@/lib/job-board/types";
import type { JobBand } from "@/lib/job-board/job-bands-response";

interface OpportunityItem {
  id: string;
  title: string;
  company: string;
  type: string;
  location: string | null;
  url: string | null;
  description: string | null;
  status: string;
  deadline: string | null;
  application: {
    id: string;
    status: string;
    notes: string | null;
    resumeFileId: string | null;
    appliedAt: string | null;
    createdAt: string;
  } | null;
}

interface EventItem {
  id: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  location: string | null;
  virtualUrl: string | null;
  capacity: number | null;
  registrationRequired: boolean;
  status: string;
  registrationCount: number;
  registration: {
    id: string;
    status: string;
    registeredAt: string;
  } | null;
}

interface JobData {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: JobWorkMode;
  salary: string | null;
  matchScore: number;
  matchLabel: "Strong match" | "Good match" | null;
  clusters: string[];
  skillOverlap: string[];
  matchReasons: JobMatchReason[];
  savedStatus: SavedJobStatus | null;
  savedNotes: string | null;
  savedAppliedAt: string | null;
  url: string;
  postedAt?: string | null;
  createdAt?: string | null;
  source?: string | null;
  band?: JobBand | null;
}

interface JobsResponse {
  jobs: JobData[];
  hasDiscovery: boolean;
  hasResume?: boolean;
  hasPersonalization?: boolean;
  totalActive: number;
  totalLocal: number;
  totalRemote: number;
  proximity: JobProximityFilter;
  totalSaved: number;
}

/** What POST /api/jobs/save stored. */
interface SaveJobResponse {
  savedJob: { status: SavedJobStatus; notes: string | null; appliedAt: string | null };
}

export default function CareerHub({
  opportunities,
  events,
}: {
  opportunities: OpportunityItem[];
  events: EventItem[];
}) {
  const [jobsData, setJobsData] = useState<JobsResponse | null>(null);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [cluster, setCluster] = useState("");
  const [proximity, setProximity] = useState<JobProximityFilter>("all");
  const [sort, setSort] = useState("recommended");
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [postedWithinDays, setPostedWithinDays] = useState("");
  const [minPay, setMinPay] = useState("");
  const [jobType, setJobType] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [drafts] = useState(createJobDrafts);

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedKeyword(keyword), 300);
    return () => clearTimeout(handle);
  }, [keyword]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);

    (async () => {
      setJobsLoading(true);
      setJobsError(null);
      const params = new URLSearchParams();
      if (cluster) params.set("cluster", cluster);
      params.set("proximity", proximity);
      if (sort) params.set("sort", sort);
      if (debouncedKeyword.trim()) params.set("q", debouncedKeyword.trim());
      if (postedWithinDays) params.set("postedWithinDays", postedWithinDays);
      if (minPay) params.set("minPay", minPay);
      if (jobType) params.set("jobType", jobType);

      try {
        const res = await fetch(`/api/jobs?${params}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Job search could not be loaded.");
        const json = await res.json();
        if (!cancelled) setJobsData(json);
      } catch {
        if (!cancelled) {
          setJobsData(null);
          setJobsError("We could not load jobs. Please try again.");
        }
      } finally {
        clearTimeout(timeout);
        if (!cancelled) setJobsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [cluster, proximity, sort, debouncedKeyword, postedWithinDays, minPay, jobType, refreshKey]);

  // VQ-R-016: a failed save used to be silently dropped here — the button
  // reset and the student never knew why. A non-ok response now throws a
  // SaveJobError carrying plain-language copy (see save-error.ts), which
  // JobCard's Save/Update button catches and shows inline.
  const handleSaveJob = useCallback(async (jobId: string, updates?: JobTrackingUpdate) => {
    const res = await fetch("/api/jobs/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobListingId: jobId, ...(updates ?? {}) }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}) as { code?: string });
      throw new SaveJobError(describeSaveError(body.code), body.code);
    }
    // The list stays up during the reload below, so show what was saved now.
    const { savedJob } = (await res.json()) as SaveJobResponse;
    const saved = { savedStatus: savedJob.status, savedNotes: savedJob.notes, savedAppliedAt: savedJob.appliedAt };
    setJobsData((data) => data && {
      ...data,
      jobs: data.jobs.map((job) => (job.id === jobId ? { ...job, ...saved } : job)),
    });
    setRefreshKey((key) => key + 1);
  }, []);

  // W4: "Not interested" and Restore. Both throw on a failed response so the
  // card or the hidden-jobs panel can show the failure; a success refetches
  // the board and the hidden list.
  const hidden = useHiddenJobs(refreshKey);
  const postHiddenAction = useCallback(async (body: Record<string, string>) => {
    const res = await fetch("/api/jobs/hidden", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`hidden job action failed with ${res.status}`);
    setRefreshKey((key) => key + 1);
  }, []);
  const handleHideJob = useCallback(
    (jobId: string) => postHiddenAction({ action: "hide", jobListingId: jobId }),
    [postHiddenAction],
  );
  const handleRestoreJob = useCallback(
    (hiddenJobId: string) => postHiddenAction({ action: "restore", hiddenJobId }),
    [postHiddenAction],
  );
  const onHide = hidden.hideEnabled ? handleHideJob : undefined;

  const matchedCount =
    jobsData?.jobs.filter((job) => job.matchScore >= 50).length ?? 0;
  const hasPersonalizedMatches = jobsData?.hasPersonalization ?? jobsData?.hasDiscovery ?? false;

  return (
    <div className="space-y-10">
      <section id="jobs">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-[var(--ink-strong)]">Jobs</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ink-muted)]">
            Explore matched roles and save the ones that fit. Track your search, events, and applications in one place.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="surface-section rounded-xl p-4 text-center">
            <Briefcase size={24} className="mx-auto mb-1 text-info" />
            <p className="text-2xl font-bold text-[var(--ink-strong)]">
              {jobsData?.totalActive ?? 0}
            </p>
            <p className="text-xs text-[var(--ink-muted)]">Available</p>
          </div>
          <div className="surface-section rounded-xl p-4 text-center">
            <MagnifyingGlass size={24} className="mx-auto mb-1 text-success" />
            <p className="text-2xl font-bold text-[var(--ink-strong)]">{matchedCount}</p>
            <p className="text-xs text-[var(--ink-muted)]">Matched</p>
          </div>
          <div className="surface-section rounded-xl p-4 text-center">
            <BookmarkSimple size={24} className="mx-auto mb-1 text-warning" />
            <p className="text-2xl font-bold text-[var(--ink-strong)]">
              {jobsData?.totalSaved ?? 0}
            </p>
            <p className="text-xs text-[var(--ink-muted)]">Saved</p>
          </div>
        </div>

        {jobsLoading && !jobsData && (
          <div className="py-12 text-center text-[var(--ink-muted)]">
            Loading jobs...
          </div>
        )}

        {jobsError && (
          <div role="alert" className="surface-section mt-6 rounded-xl p-4">
            <p className="text-sm text-danger">{jobsError}</p>
            <button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="primary-button mt-3 min-h-11 px-4 py-2 text-sm">
              Retry job search
            </button>
          </div>
        )}

        {/* Stays up while the jobs load again, so the card a student is working on does not leave the screen. */}
        {jobsData && (
          <div className="mt-6 space-y-6">
            {!hasPersonalizedMatches && (
              <div className="surface-section rounded-xl border-l-4 border-[var(--accent-gold)] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-[var(--ink-strong)]">
                      Add career discovery or resume skills to unlock personalized job matches.
                    </p>
                    <p className="mt-1 text-xs leading-5 text-[var(--ink-muted)]">
                      Sage can use your interests, strengths, skills, and resume to give better matches.
                    </p>
                  </div>
                  <AskSageLink
                    prompt="Help me complete career discovery. Ask about my interests, strengths, and schedule. Also ask what job I want."
                    label="Start with Sage"
                    variant="button"
                    className="shrink-0"
                  />
                </div>
              </div>
            )}

            {hasPersonalizedMatches && (
              <JobRecommendations jobs={jobsData.jobs} drafts={drafts} onSave={handleSaveJob} onHide={onHide} />
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[var(--ink-strong)]">
                  {proximity === "local"
                    ? "Local Jobs"
                    : proximity === "remote"
                      ? "Remote Jobs"
                      : "All Jobs"}
                </h3>
                <p role="status" className="min-h-5 text-sm text-[var(--ink-muted)]">
                  {jobsLoading ? "Updating jobs..." : ""}
                </p>
              </div>
              <JobFilters
                cluster={cluster}
                proximity={proximity}
                sort={sort}
                keyword={keyword}
                postedWithinDays={postedWithinDays}
                minPay={minPay}
                jobType={jobType}
                localCount={jobsData?.totalLocal ?? 0}
                remoteCount={jobsData?.totalRemote ?? 0}
                onClusterChange={setCluster}
                onProximityChange={setProximity}
                onSortChange={setSort}
                onKeywordChange={setKeyword}
                onPostedChange={setPostedWithinDays}
                onMinPayChange={setMinPay}
                onJobTypeChange={setJobType}
              />
            </div>

            <HiddenJobsPanel state={hidden} onRestore={handleRestoreJob} />

            {jobsData.jobs.length === 0 ? (
              <div className="surface-section rounded-xl p-6 text-center text-sm text-[var(--ink-muted)]">
                {proximity === "local"
                  ? "No local jobs found in your class search area yet. Try switching to Remote or All, or ask your teacher to widen the search radius."
                  : proximity === "remote"
                    ? "No remote jobs available right now. Switch to Local to see in-person roles near you."
                    : "No jobs available right now. Check back after your teacher's next refresh."}
              </div>
            ) : (
              <BandedJobList jobs={jobsData.jobs} drafts={drafts} onSave={handleSaveJob} onHide={onHide} />
            )}
          </div>
        )}
      </section>

      <section id="opportunities">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-[var(--ink-strong)]">Opportunities</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ink-muted)]">
            Save roles, attach your resume, and keep your applications up to date.
          </p>
        </div>
        <OpportunitiesHub opportunities={opportunities} />
      </section>

      <section id="events">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-[var(--ink-strong)]">Events</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ink-muted)]">
            Register for workshops, fairs, and hiring events right from this page.
          </p>
        </div>
        <EventsHub events={events} />
      </section>
    </div>
  );
}
