import type { JobTrackingUpdate } from "./JobCard";

/** The status and notes a student changed on the job cards and has not saved yet. */
export interface JobDrafts {
  /** What the student changed on this job. A field they did not touch is absent. */
  get: (jobId: string) => JobTrackingUpdate | undefined;
  edit: (jobId: string, change: JobTrackingUpdate) => void;
  /** Drops what was sent and saved. Words typed while the save was on its way stay. */
  saved: (jobId: string, sent: JobTrackingUpdate) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Lives on the page, not in each card. A save can change match scores, so a
 * card can move to another group or below the first 20, and a card that moves
 * starts over. Never share one between pages: on a shared computer the next
 * student would see these notes.
 */
export function createJobDrafts(): JobDrafts {
  const drafts = new Map<string, JobTrackingUpdate>();
  const listeners = new Set<() => void>();

  const tell = () => listeners.forEach((listener) => listener());

  return {
    get: (jobId) => drafts.get(jobId),
    edit(jobId, change) {
      drafts.set(jobId, { ...drafts.get(jobId), ...change });
      tell();
    },
    saved(jobId, sent) {
      const left = { ...drafts.get(jobId) };
      if (left.status === sent.status) delete left.status;
      if (left.notes === sent.notes) delete left.notes;
      if (Object.keys(left).length > 0) drafts.set(jobId, left);
      else drafts.delete(jobId);
      tell();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
