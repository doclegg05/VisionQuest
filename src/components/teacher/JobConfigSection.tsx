"use client";

import { useCallback, useState, useEffect, useId } from "react";
import { Briefcase, ArrowClockwise } from "@phosphor-icons/react";
import { DEFAULT_JOB_SOURCES, JOB_SOURCE_OPTIONS, getJobSourceMode } from "@/lib/job-board/source-options";
import type { JobScrapeRunStatusResult, JobSourceHealthResult } from "@/lib/job-board/types";
import { LoadFailed } from "@/components/ui/LoadFailed";
import { NO_ANSWER_ENDING, sendStudentAction } from "@/lib/teacher/student-action";
import { TeacherJobResultsPanel } from "./TeacherJobResultsPanel";

interface ClassOption {
  id: string;
  name: string;
  code: string;
}

type LocalJobPriority = "prefer_local" | "local_only" | "balanced";

interface JobConfig {
  id: string;
  classId: string;
  region: string;
  radius: number;
  sources: string[];
  autoRefresh: boolean;
  localJobPriority: LocalJobPriority;
  lastScrapedAt: string | null;
}

const RADIUS_OPTIONS = [10, 25, 50];
const SOURCE_GROUPS = [
  { mode: "local", label: "Local / physical" },
  { mode: "remote", label: "Remote" },
  { mode: "mixed", label: "Mixed" },
] as const;

const LOCAL_JOB_PRIORITY_OPTIONS: Array<{
  value: LocalJobPriority;
  title: string;
  description: string;
}> = [
  {
    value: "prefer_local",
    title: "Prefer local (recommended)",
    description:
      "Local in-person jobs near the class region rank highest in Best Match. Remote jobs still appear but score lower. Onsite roles outside the region score lowest.",
  },
  {
    value: "local_only",
    title: "Local only",
    description:
      "Hide remote roles from this class's job board entirely. Students see in-region onsite and hybrid jobs only.",
  },
  {
    value: "balanced",
    title: "Balanced",
    description:
      "Treat local in-region jobs and remote jobs equally in Best Match. Use this when remote work is a realistic path for your students.",
  },
];

/**
 * True when "WV Local Jobs" (careeronestop) is on for this class but the
 * CareerOneStop keys have not been set — the class's default local-jobs
 * source would otherwise fail silently. `sourceHealth` empty means the
 * status call hasn't returned yet, so this deliberately reports false rather
 * than flashing the nudge before real data loads.
 */
export function shouldShowCareerOneStopNudge(
  sources: string[],
  sourceHealth: JobSourceHealthResult[],
): boolean {
  if (!sources.includes("careeronestop")) return false;
  const status = sourceHealth.find((source) => source.source === "careeronestop");
  return status ? !status.configured : false;
}

export function CareerOneStopUnconfiguredNotice({
  sources,
  sourceHealth,
}: {
  sources: string[];
  sourceHealth: JobSourceHealthResult[];
}) {
  if (!shouldShowCareerOneStopNudge(sources, sourceHealth)) return null;
  return (
    <p
      className="rounded-lg border border-[var(--error)]/40 px-3 py-2 text-sm text-danger"
      role="alert"
    >
      WV Local Jobs is not on. Select WVU Medicine below to get jobs without a key. Save your choice, then refresh.
    </p>
  );
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    return typeof data.error === "string" ? data.error : fallback;
  } catch {
    return fallback;
  }
}

type LoadStatus = "loading" | "ready" | "failed";

function logLoadFailure(what: string, error: unknown): void {
  console.error(`Failed to load ${what}:`, error instanceof Error ? error.message : "Unknown error");
}

export function JobConfigSection() {
  const [classLoad, setClassLoad] = useState<LoadStatus>("loading");
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [config, setConfig] = useState<JobConfig | null>(null);
  const [activeJobCount, setActiveJobCount] = useState(0);
  /** The form shows only when this is "ready": saved over settings that did not load, it would replace them. */
  const [configLoad, setConfigLoad] = useState<LoadStatus>("loading");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [scrapeRun, setScrapeRun] = useState<JobScrapeRunStatusResult | null>(null);
  const [recentRuns, setRecentRuns] = useState<JobScrapeRunStatusResult[]>([]);
  const [sourceHealth, setSourceHealth] = useState<JobSourceHealthResult[]>([]);
  const [statusRefreshKey, setStatusRefreshKey] = useState(0);
  const [jobBoardError, setJobBoardError] = useState<string | null>(null);
  const [jobBoardNotice, setJobBoardNotice] = useState<string | null>(null);

  // Form state
  const [region, setRegion] = useState("");
  const [radius, setRadius] = useState(25);
  const [sources, setSources] = useState<string[]>([...DEFAULT_JOB_SOURCES]);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [localJobPriority, setLocalJobPriority] = useState<LocalJobPriority>("prefer_local");
  const classSelectId = useId();
  const regionId = useId();
  const radiusId = useId();
  const sourcesId = useId();
  const scrapeInProgress = scrapeRun?.status === "queued" || scrapeRun?.status === "processing";
  const failedSources = scrapeRun?.sourceResults
    .filter((source) => source.status === "failed")
    .map((source) => source.source) ?? [];
  const selectedSourceHealth = sourceHealth.filter((source) => source.selected);
  const selectedUnavailableSources = sourceHealth.filter(
    (source) => sources.includes(source.source) && !source.configured,
  );

  const loadClasses = useCallback(async () => {
    try {
      const res = await fetch("/api/teacher/classes");
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      const list: ClassOption[] = (data.classes ?? data ?? []).map((c: { id: string; name: string; code: string }) => ({
        id: c.id,
        name: c.name,
        code: c.code,
      }));
      setClasses(list);
      if (list.length > 0) setSelectedClassId(list[0].id);
      setClassLoad("ready");
    } catch (error) {
      logLoadFailure("classes", error);
      setClassLoad("failed");
    }
  }, []);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const [configRefreshKey, setConfigRefreshKey] = useState(0);

  useEffect(() => {
    if (!selectedClassId) return;
    let cancelled = false;
    (async () => {
      setConfigLoad("loading");
      try {
        const res = await fetch(`/api/teacher/jobs/config?classId=${encodeURIComponent(selectedClassId)}`);
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const data = await res.json();
        if (cancelled) return;
        setConfig(data.config);
        setActiveJobCount(data.activeJobCount);
        if (data.config) {
          setRegion(data.config.region);
          setRadius(data.config.radius);
          setSources(data.config.sources);
          setAutoRefresh(data.config.autoRefresh);
          setLocalJobPriority((data.config.localJobPriority as LocalJobPriority) ?? "prefer_local");
        } else {
          setRegion("");
          setRadius(25);
          setSources([...DEFAULT_JOB_SOURCES]);
          setAutoRefresh(true);
          setLocalJobPriority("prefer_local");
        }
        setConfigLoad("ready");
      } catch (error) {
        if (cancelled) return;
        logLoadFailure("job settings", error);
        setConfigLoad("failed");
      }
    })();
    return () => { cancelled = true; };
  }, [selectedClassId, configRefreshKey]);

  useEffect(() => {
    if (!selectedClassId) return;
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/teacher/jobs/status?classId=${encodeURIComponent(selectedClassId)}`);
      if (!cancelled && res.ok) {
        const data = await res.json();
        setScrapeRun(data.latestRun ?? null);
        setRecentRuns(data.recentRuns ?? []);
        setSourceHealth(data.sourceHealth ?? []);
        if (typeof data.activeJobCount === "number") {
          setActiveJobCount(data.activeJobCount);
        }
        if (data.lastScrapedAt === null || typeof data.lastScrapedAt === "string") {
          setConfig((current) => current ? { ...current, lastScrapedAt: data.lastScrapedAt } : current);
        }
      } else if (!cancelled) {
        setJobBoardError(await readErrorMessage(res, "Could not load Job Scout status."));
      }
    })();
    return () => { cancelled = true; };
  }, [selectedClassId, statusRefreshKey]);

  useEffect(() => {
    if (!scrapeInProgress) return;
    const timer = window.setInterval(() => {
      setStatusRefreshKey((key) => key + 1);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [scrapeInProgress]);

  const handleSave = async () => {
    setJobBoardNotice(null);
    if (sources.length === 0) {
      setJobBoardError("The job settings were not saved. Pick at least one job source.");
      return;
    }
    setSaving(true);
    setJobBoardError(null);
    const result = await sendStudentAction({
      url: "/api/teacher/jobs/config",
      method: "PUT",
      body: { classId: selectedClassId, region, radius, sources, autoRefresh, localJobPriority },
      failed: "The job settings were not saved.",
    });
    if (result.ok) {
      setJobBoardNotice("Job board config saved.");
      setConfigRefreshKey((k) => k + 1);
      setStatusRefreshKey((key) => key + 1);
    } else {
      setJobBoardError(result.message);
    }
    setSaving(false);
  };

  const handleRefresh = async (retrySources?: string[]) => {
    setRefreshing(true);
    setJobBoardError(null);
    setJobBoardNotice(null);
    try {
      const res = await fetch("/api/teacher/jobs/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: selectedClassId,
          sources: retrySources && retrySources.length > 0 ? retrySources : undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setScrapeRun(data.run ?? null);
        if (typeof data.message === "string") {
          setJobBoardNotice(data.message);
        }
        setStatusRefreshKey((key) => key + 1);
      } else {
        setJobBoardError(await readErrorMessage(res, "Could not queue Job Scout refresh."));
      }
    } catch (error) {
      // Without this a dropped connection left the button on "Queueing..." for good.
      console.error("Job refresh got no answer:", error instanceof Error ? error.name : "unknown");
      setJobBoardError(`The job refresh did not start. ${NO_ANSWER_ENDING}`);
    } finally {
      setRefreshing(false);
    }
  };

  const toggleSource = (source: string) => {
    setSources((prev) =>
      prev.includes(source)
        ? prev.filter((s) => s !== source)
        : [...prev, source],
    );
  };

  if (classLoad === "loading") return <p className="text-[var(--ink-muted)]">Loading classes...</p>;
  if (classLoad === "failed") return <LoadFailed message="We could not load your classes." onRetry={loadClasses} />;
  if (classes.length === 0) {
    return <p className="text-[var(--ink-muted)]">No classes found.</p>;
  }

  return (
    <div className="space-y-6">
      {/* Class selector */}
      <div>
        <label htmlFor={classSelectId} className="text-sm font-medium text-[var(--ink-strong)] block mb-1">Class</label>
        <select
          id={classSelectId}
          value={selectedClassId}
          onChange={(e) => setSelectedClassId(e.target.value)}
          className="rounded-lg bg-[var(--surface-raised)] text-[var(--ink-strong)] border border-[var(--border)] px-3 py-2 text-sm w-full max-w-xs"
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.code})
            </option>
          ))}
        </select>
      </div>

      {(jobBoardError || jobBoardNotice) && (
        <div
          role={jobBoardError ? "alert" : "status"}
          className={`rounded-lg border px-3 py-2 text-sm ${
            jobBoardError
              ? "border-[var(--error)]/40 text-danger"
              : "border-[var(--border)] text-[var(--ink-muted)]"
          }`}
        >
          {jobBoardError ?? jobBoardNotice}
        </div>
      )}

      {configLoad === "loading" && <p className="text-[var(--ink-muted)]">Loading config...</p>}
      {configLoad === "failed" && (
        <LoadFailed
          message="We could not load the job settings for this class."
          onRetry={() => setConfigRefreshKey((key) => key + 1)}
        />
      )}
      {configLoad === "ready" && (
        <>
          {/* Status display */}
          {config && (
            <div className="surface-section rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-[var(--ink-strong)]">
                  <Briefcase size={16} className="inline mr-1" />
                  <strong>{activeJobCount}</strong> active jobs
                </p>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Last refreshed: {config.lastScrapedAt
                    ? new Date(config.lastScrapedAt).toLocaleDateString()
                    : "Never"}
                </p>
              </div>
              <button
                onClick={() => void handleRefresh()}
                disabled={refreshing || scrapeInProgress}
                className="flex items-center gap-1 text-sm px-3 py-2 rounded-lg bg-[var(--primary)] text-white hover:opacity-90 transition-opacity disabled:opacity-50 pointer-coarse:min-h-11"
              >
                <ArrowClockwise size={16} className={refreshing || scrapeInProgress ? "animate-spin" : ""} />
                {scrapeInProgress ? "Refreshing..." : refreshing ? "Queueing..." : "Refresh Now"}
              </button>
            </div>
          )}

          {scrapeRun && (
            <div className="surface-section rounded-xl p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[var(--ink-strong)]">
                    Job Scout status: {scrapeRun.status}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Sources {scrapeRun.completedSources}/{scrapeRun.totalSources}
                    {scrapeRun.failedSources > 0 ? `, ${scrapeRun.failedSources} failed` : ""}
                    {" · "}
                    {scrapeRun.totalFetched} fetched, {scrapeRun.totalUpserted} saved
                  </p>
                  {scrapeRun.error && (
                    <p className="mt-2 text-xs text-danger">{scrapeRun.error}</p>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  {scrapeRun.completedAt
                    ? `Completed ${new Date(scrapeRun.completedAt).toLocaleString()}`
                    : scrapeRun.startedAt
                      ? `Started ${new Date(scrapeRun.startedAt).toLocaleString()}`
                      : `Queued ${new Date(scrapeRun.queuedAt).toLocaleString()}`}
                </p>
              </div>
              {scrapeRun.sourceResults.length > 0 && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {scrapeRun.sourceResults.map((source) => (
                    <div
                      key={source.id}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--ink-strong)]">{source.source}</span>
                        <span className="text-xs text-[var(--ink-muted)]">{source.status}</span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">
                        {source.fetchedCount} fetched, {source.upsertedCount} saved
                      </p>
                      {source.error && (
                        <p className="mt-1 text-xs text-danger">{source.error}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {failedSources.length > 0 && !scrapeInProgress && (
                <button
                  type="button"
                  onClick={() => void handleRefresh(failedSources)}
                  disabled={refreshing}
                  className="mt-3 inline-flex items-center justify-center rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-raised)] disabled:opacity-50 pointer-coarse:min-h-11"
                >
                  Retry failed sources
                </button>
              )}
            </div>
          )}

          {selectedSourceHealth.length > 0 && (
            <div className="surface-section rounded-xl p-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[var(--ink-strong)]">Source health</p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Recent source reliability and configuration status.
                  </p>
                </div>
                {selectedUnavailableSources.length > 0 && (
                  <p className="text-xs text-danger">
                    {selectedUnavailableSources.length} selected source
                    {selectedUnavailableSources.length === 1 ? "" : "s"} need configuration.
                  </p>
                )}
              </div>
              <div className="mt-3 grid gap-2 lg:grid-cols-3">
                {selectedSourceHealth.map((source) => (
                  <div
                    key={source.source}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--ink-strong)]">{source.label}</span>
                      <span className={`text-xs ${source.configured ? "text-[var(--ink-muted)]" : "text-danger"}`}>
                        {source.configured ? "configured" : "missing key"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {source.successRate === null ? "No recent runs" : `${source.successRate}% success`}
                      {source.lastStatus ? ` · last ${source.lastStatus}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {source.lastFetchedCount} fetched, {source.lastUpsertedCount} saved
                    </p>
                    {source.lastError && (
                      <p className="mt-1 text-xs text-danger">{source.lastError}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {recentRuns.length > 1 && (
            <div className="surface-section rounded-xl p-4">
              <p className="text-sm font-medium text-[var(--ink-strong)]">Recent scrape history</p>
              <div className="mt-3 space-y-2">
                {recentRuns.slice(0, 5).map((run) => (
                  <div
                    key={run.id}
                    className="flex flex-col gap-1 rounded-lg border border-[var(--border)] px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <p className="text-xs text-[var(--ink-strong)]">
                      {run.status} · {run.completedSources}/{run.totalSources} sources · {run.totalUpserted} saved
                    </p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {run.completedAt
                        ? new Date(run.completedAt).toLocaleString()
                        : new Date(run.queuedAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {config && (
            <TeacherJobResultsPanel
              key={selectedClassId}
              classId={selectedClassId}
              refreshKey={statusRefreshKey}
            />
          )}

          {/* Config form */}
          <div className="space-y-4">
            <div>
              <label htmlFor={regionId} className="text-sm font-medium text-[var(--ink-strong)] block mb-1">
                Region
              </label>
              <input
                id={regionId}
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g., Charleston, WV"
                className="rounded-lg bg-[var(--surface-raised)] text-[var(--ink-strong)] border border-[var(--border)] px-3 py-2 text-sm w-full max-w-sm"
              />
            </div>

            <div>
              <label htmlFor={radiusId} className="text-sm font-medium text-[var(--ink-strong)] block mb-1">
                Search Radius
              </label>
              <select
                id={radiusId}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
                className="rounded-lg bg-[var(--surface-raised)] text-[var(--ink-strong)] border border-[var(--border)] px-3 py-2 text-sm"
              >
                {RADIUS_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r} miles
                  </option>
                ))}
              </select>
              {(sources.includes("wvumedicine") || sources.includes("localemployers")) && (
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
                  Direct employer feeds search your city in West Virginia. They do not use the mile radius.
                </p>
              )}
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-[var(--ink-strong)] mb-2">
                Local vs remote priority
              </legend>
              <p className="mb-3 text-xs text-[var(--ink-muted)]">
                Controls how the job board ranks (or hides) jobs based on whether they are local to
                your class region.
              </p>
              <div className="grid gap-2">
                {LOCAL_JOB_PRIORITY_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    htmlFor={`localJobPriority-${opt.value}`}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                      localJobPriority === opt.value
                        ? "border-[var(--accent-blue)] bg-[var(--badge-info-bg)]"
                        : "border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--ink-muted)]"
                    }`}
                  >
                    <input
                      type="radio"
                      id={`localJobPriority-${opt.value}`}
                      name="localJobPriority"
                      value={opt.value}
                      checked={localJobPriority === opt.value}
                      onChange={() => setLocalJobPriority(opt.value)}
                      className="mt-1"
                    />
                    <span className="flex flex-col gap-1">
                      <span className="text-sm font-medium text-[var(--ink-strong)]">
                        {opt.title}
                      </span>
                      <span className="text-xs text-[var(--ink-muted)]">
                        {opt.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <p id={sourcesId} className="text-sm font-medium text-[var(--ink-strong)] block mb-2">
                Job Sources
              </p>
              <CareerOneStopUnconfiguredNotice sources={sources} sourceHealth={sourceHealth} />
              <div role="group" aria-labelledby={sourcesId} className="mt-2 grid gap-3 lg:grid-cols-3">
                {SOURCE_GROUPS.map((group) => (
                  <div key={group.mode} className="rounded-lg border border-[var(--border)] p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {group.label}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {JOB_SOURCE_OPTIONS
                        .filter((option) => getJobSourceMode(option.value) === group.mode)
                        .map((opt) => (
                          <div key={opt.value} className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => toggleSource(opt.value)}
                              aria-pressed={sources.includes(opt.value)}
                              className={`inline-flex items-center pointer-coarse:min-h-11 text-sm px-3 py-1.5 rounded-lg border transition-colors ${
                                sources.includes(opt.value)
                                  ? "bg-[var(--badge-info-bg)] border-[var(--accent-blue)] text-[var(--badge-info-text)]"
                                  : "bg-[var(--surface-raised)] border-[var(--border)] text-[var(--ink-muted)]"
                              }`}
                            >
                              {opt.label}
                            </button>
                            {sourceHealth.find(
                              (source) =>
                                source.source === opt.value &&
                                sources.includes(opt.value) &&
                                !source.configured,
                            ) && (
                              <span className="px-1 text-xs text-danger">Unavailable</span>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="autoRefresh"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="rounded"
              />
              <label htmlFor="autoRefresh" className="text-sm text-[var(--ink-strong)]">
                Auto-refresh every Monday at 6 AM
              </label>
            </div>

            <button
              onClick={handleSave}
              disabled={saving || !region.trim()}
              className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 pointer-coarse:min-h-11"
            >
              {saving ? "Saving..." : config ? "Update Config" : "Enable Job Board"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
