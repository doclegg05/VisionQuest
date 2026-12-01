/**
 * The deployed commit, shortened to 7 characters, for `/api/health` and the
 * ops status route.
 *
 * Render sets `RENDER_GIT_COMMIT` to the full hash of the commit a deploy was
 * built from, at build time and in the running service. The repository is
 * public, so the hash is not sensitive. Anything that is not 7 to 40 hex
 * characters is treated as absent, so this can never echo an arbitrary
 * environment value: absent or malformed answers `null`.
 */
export const SHORT_COMMIT_LENGTH = 7;
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;

export function shortCommit(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  if (!COMMIT_PATTERN.test(trimmed)) return null;
  return trimmed.slice(0, SHORT_COMMIT_LENGTH).toLowerCase();
}

export function deployedShortCommit(env: NodeJS.ProcessEnv = process.env): string | null {
  return shortCommit(env.RENDER_GIT_COMMIT);
}
