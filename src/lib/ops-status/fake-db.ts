// Test double for `@/lib/db` used by the ops-status tests. Not imported by app
// code. It answers each fixed query by its SQL text, so the module under test
// and the real rate limiter run unchanged against it.

export interface FakeDbState {
  ledgerIn: "visionquest" | "public" | "none";
  ledger: Array<{ name: string; finished: boolean }>;
  cronJobs: Array<{ jobname: string; active: boolean }>;
  latestRuns: Array<{ jobname: string; status: string; start_time: Date; return_message?: string | null }>;
  cronFails: boolean;
  counts: Record<string, number>;
  openFailedExtractions: number;
  rateCount: number;
  failCounts: boolean;
  rateFails: boolean;
}

export function freshState(): FakeDbState {
  return {
    ledgerIn: "visionquest",
    ledger: [],
    cronJobs: [],
    latestRuns: [],
    cronFails: false,
    counts: { pending: 0, processing: 0, failed: 0 },
    openFailedExtractions: 0,
    rateCount: 0,
    failCounts: false,
    rateFails: false,
  };
}

function sqlText(first: unknown): string {
  if (Array.isArray(first)) return first.join("?");
  if (first && typeof first === "object" && "strings" in first) {
    const { strings } = first as { strings: readonly string[] };
    return strings.join("?");
  }
  return String(first);
}

function answer(state: FakeDbState, text: string): unknown {
  if (text.includes("RateLimitEntry")) {
    if (state.rateFails) throw new Error("rate limit store down");
    state.rateCount += 1;
    return [{ count: state.rateCount, resetTime: new Date(Date.now() + 60_000) }];
  }
  if (text.includes("to_regclass")) {
    return [{ in_app_schema: state.ledgerIn === "visionquest", in_public: state.ledgerIn === "public" }];
  }
  if (text.includes("_prisma_migrations")) return state.ledger;
  if (text.includes("cron.job_run_details")) {
    if (state.cronFails) throw new Error("permission denied for schema cron at db.internal.example:5432");
    return state.latestRuns;
  }
  if (text.includes("cron.job")) {
    if (state.cronFails) throw new Error("permission denied for schema cron");
    return state.cronJobs;
  }
  return [];
}

export function fakeDb(state: FakeDbState) {
  const count = async (args: { where: { status: string } }) => {
    if (state.failCounts) throw new Error(`connection refused ${["postgresql://u", "p@host/db"].join(":")}`);
    return args.where.status === "open" ? state.openFailedExtractions : (state.counts[args.where.status] ?? 0);
  };
  return {
    $queryRaw: async (first: unknown) => answer(state, sqlText(first)),
    $executeRaw: async () => 0,
    backgroundJob: { count },
    failedExtraction: { count },
  };
}
