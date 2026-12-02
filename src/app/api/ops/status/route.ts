import { NextResponse } from "next/server";
import { clientIpBucket } from "@/lib/client-ip";
import { deployedShortCommit } from "@/lib/deployed-commit";
import { logger } from "@/lib/logger";
import { collectOpsStatus } from "@/lib/ops-status/collect";
import { opsStatusSchema } from "@/lib/ops-status/schema";
import { checkOpsToken } from "@/lib/ops-status/token";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/ops/status: production's state in counts, for the "Ops status"
 * workflow (RH2). Guarded by OPS_READ_TOKEN, a bearer used for nothing else.
 *
 * Order: the rate limit first, so every guess is counted, right or wrong;
 * then the token; then the read. A caller without the valid token gets the
 * same plain 401 whether or not OPS_READ_TOKEN is configured, so the answer
 * does not say which. An unset or malformed OPS_READ_TOKEN (anything but 64
 * hex characters) keeps the route closed and is logged once per process.
 * 503 means only that the rate limiter's store is down. The body matches src/lib/ops-status/schema.ts: states, counts, times,
 * the public commit hash, migration folder names and fixed setting and job
 * names only.
 */
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const NO_STORE = { "Cache-Control": "no-store" };
let unconfiguredLogged = false;

function fail(status: number, error: string, headers: Record<string, string> = {}) {
  return NextResponse.json({ success: false, data: null, error }, { status, headers: { ...NO_STORE, ...headers } });
}

export async function GET(req: Request) {
  const limit = await rateLimit(`ops-status:${clientIpBucket(req)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (limit.degraded) return fail(503, "Unavailable");
  if (!limit.success) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetTime - Date.now()) / 1000));
    return fail(429, "Too many requests", { "Retry-After": String(retryAfter) });
  }

  const check = checkOpsToken(req.headers.get("authorization"), process.env.OPS_READ_TOKEN);
  if (check === "unconfigured") {
    if (!unconfiguredLogged) {
      unconfiguredLogged = true;
      logger.error("Ops status is closed: OPS_READ_TOKEN is unset or not 64 hex characters", { alert: "ops_token_unconfigured" });
    }
    return fail(401, "Unauthorized");
  }
  if (check === "denied") {
    // Never the header or any part of it: a near miss would leak the token.
    logger.warn("Ops status refused a request without a valid token", { surface: "ops-status" });
    return fail(401, "Unauthorized");
  }

  // The schema is checked here too, so a field added to the collector that
  // the schema does not allow fails closed instead of reaching a public log.
  const parsed = opsStatusSchema.safeParse(await collectOpsStatus({ env: process.env, commit: deployedShortCommit() }));
  if (!parsed.success) {
    logger.error("Ops status body failed its schema", { alert: "ops_status_schema" });
    return fail(500, "Unavailable");
  }
  const data = parsed.data;
  return NextResponse.json({ success: true, data, error: null }, { status: 200, headers: NO_STORE });
}
