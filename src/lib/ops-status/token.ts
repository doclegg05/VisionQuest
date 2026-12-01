import { constantTimeEqual } from "@/lib/csrf";

/**
 * The bearer check for `GET /api/ops/status`. `OPS_READ_TOKEN` is its own
 * secret, used for nothing else, and the spec makes it 64 random hex
 * characters. A configured value shorter than 32 characters is treated as
 * unset: the route is then closed (503) rather than guarded by a guessable
 * token. The comparison runs through the shared digest-based helper, so its
 * time says nothing about the token's length or how close a guess was.
 */
export const MIN_OPS_TOKEN_LENGTH = 32;

export type OpsTokenCheck = "ok" | "denied" | "unconfigured";

export function checkOpsToken(authorization: string | null, configured: string | undefined): OpsTokenCheck {
  const token = (configured ?? "").trim();
  if (token.length < MIN_OPS_TOKEN_LENGTH) return "unconfigured";
  if (!authorization) return "denied";
  return constantTimeEqual(authorization, `Bearer ${token}`) ? "ok" : "denied";
}
