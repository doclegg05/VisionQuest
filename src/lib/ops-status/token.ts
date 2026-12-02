import { constantTimeEqual } from "@/lib/csrf";

/**
 * The bearer check for `GET /api/ops/status`. `OPS_READ_TOKEN` is its own
 * secret, used for nothing else, and must be exactly 64 hex characters
 * (`openssl rand -hex 32`); surrounding whitespace, such as a newline pasted
 * into the Render dashboard, is trimmed. Any other value counts as unset, so
 * the route is closed rather than guarded by a weak token. The comparison
 * runs through the shared digest-based helper, so its time says nothing about
 * the token's length or how close a guess was.
 */
export const OPS_TOKEN_PATTERN = /^[0-9a-f]{64}$/i;

export type OpsTokenCheck = "ok" | "denied" | "unconfigured";

export function checkOpsToken(authorization: string | null, configured: string | undefined): OpsTokenCheck {
  const token = (configured ?? "").trim();
  if (!OPS_TOKEN_PATTERN.test(token)) return "unconfigured";
  if (!authorization) return "denied";
  return constantTimeEqual(authorization, `Bearer ${token}`) ? "ok" : "denied";
}
