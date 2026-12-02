/**
 * The welcome tour (FS2, decision V1): what VisionQuest is for, in the order a
 * new student will live it, ending at orientation.
 *
 * One typed list so the words and the route each stop describes cannot drift
 * apart. Each stop's icon lives in `tour-stop-icons.ts`, keyed by `id`, so
 * this file imports nothing: e2e specs read it, and Playwright cannot load
 * the icon package. `tour-stops.test.ts` checks that every route is a live
 * student page and that the copy stays at a sixth-grade reading level. Britt
 * approves the words; change them here and nowhere else.
 */
export interface TourStopContent {
  /** Stable key, for React, tests and the icon map. */
  readonly id: string;
  /** The student page this stop describes. */
  readonly route: string;
  readonly heading: string;
  /** Exactly two short sentences. */
  readonly body: string;
}

const STOPS = [
  {
    id: "orientation",
    route: "/orientation",
    heading: "Start with orientation",
    body: "Orientation is your first step. You fill out forms and learn how SPOKES works, with your instructor, so you may need to wait for them.",
  },
  {
    id: "career",
    route: "/career",
    heading: "Find your career path",
    body: "Sage, the coach in VisionQuest, asks what you like and what you are good at. When orientation is done and you have a goal, the Career page shows jobs that fit you.",
  },
  {
    id: "sage",
    route: "/chat",
    heading: "Meet Sage, your AI coach",
    body: "Ask Sage about goals, forms, classes or jobs, and check big things with your instructor. Sage is a computer program, not a person, so it can make mistakes.",
  },
  {
    id: "learning",
    route: "/learning",
    heading: "Learn and earn certificates",
    body: "Your classes and learning sites are on the Learning page. When you pass a test, claim your badge and add your certificate on that page.",
  },
  {
    id: "portfolio",
    route: "/portfolio",
    heading: "Build your portfolio",
    body: "After orientation, use the Portfolio page to build your resume and keep your work. You can show it to a boss or print your resume.",
  },
  {
    id: "jobs",
    route: "/career",
    heading: "Get ready for work",
    body: "Earn your Ready to Work certificate to show you are ready for a job. When orientation is done and you have a goal, find jobs on the Career page.",
  },
] as const satisfies readonly TourStopContent[];

/** The id of a stop in the list; the icon map must cover every one. */
export type TourStopId = (typeof STOPS)[number]["id"];

export interface TourStop extends TourStopContent {
  readonly id: TourStopId;
}

export const TOUR_STOPS: readonly TourStop[] = STOPS;
