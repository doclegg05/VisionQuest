/**
 * "Take the tour again" (FS2). The welcome page normally sends a student who
 * has finished the tour home; this query string is the one way back in, so
 * the Help page and the welcome page share it from here.
 */
export const TOUR_AGAIN_PARAM = "tour";
export const TOUR_AGAIN_VALUE = "again";
export const TOUR_AGAIN_HREF = `/welcome?${TOUR_AGAIN_PARAM}=${TOUR_AGAIN_VALUE}`;

/** True when the welcome page was opened to replay the tour. */
export function isTourAgain(value: string | string[] | undefined): boolean {
  return value === TOUR_AGAIN_VALUE;
}

/** Where a replayed tour sends the student when they close it or finish. */
export const TOUR_AGAIN_RETURN = "/help";
