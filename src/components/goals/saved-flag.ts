/** The query flag the empty page's save adds (FIRST_GOAL_SAVED_PATH in create-goal.ts). */
export const SAVED_FLAG_PARAM = "saved";

/**
 * The address without the saved flag, or null when it carries none. Used to
 * clear the flag once the notice has shown, so a reload, Back or a bookmark
 * shows the plain board, and so the empty page never saves from that address.
 */
export function withoutSavedFlag(href: string): string | null {
  const url = new URL(href, "http://visionquest.invalid");
  if (!url.searchParams.has(SAVED_FLAG_PARAM)) return null;
  url.searchParams.delete(SAVED_FLAG_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Clears the saved flag in place: no navigation, so what is on screen stays. */
export function clearSavedFlagFromAddress(): void {
  const next = withoutSavedFlag(`${window.location.pathname}${window.location.search}${window.location.hash}`);
  if (next !== null) window.history.replaceState(null, "", next);
}
