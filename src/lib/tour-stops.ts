import {
  Briefcase,
  ChatCircleDots,
  ClipboardText,
  Compass,
  GraduationCap,
  Handshake,
  type Icon,
} from "@phosphor-icons/react";

/**
 * The welcome tour (FS2, decision V1): what VisionQuest is for, in the order a
 * new student will live it, ending at orientation.
 *
 * One typed list so the words, the icons and the route each stop describes
 * cannot drift apart. `tour-stops.test.ts` checks that every route is a live
 * student page and that the copy stays at a sixth-grade reading level. Britt
 * approves the words; change them here and nowhere else.
 */
export interface TourStop {
  /** Stable key, for React and tests. */
  readonly id: string;
  /** The student page this stop describes. */
  readonly route: string;
  readonly heading: string;
  /** Exactly two short sentences. */
  readonly body: string;
  readonly icon: Icon;
}

export const TOUR_STOPS: readonly TourStop[] = [
  {
    id: "orientation",
    route: "/orientation",
    heading: "Start with orientation",
    // FS10: the rest of VisionQuest stays closed until the instructor approves orientation.
    body: "Orientation comes first: you sign forms and learn how SPOKES works. When your instructor says yes, the rest of VisionQuest opens.",
    icon: ClipboardText,
  },
  {
    id: "career",
    route: "/career",
    heading: "Find your career path",
    body: "Sage, the coach in VisionQuest, asks what you like and what you are good at. Once your instructor says yes to orientation and you have a goal, the Career page shows jobs that fit you.",
    icon: Compass,
  },
  {
    id: "sage",
    route: "/chat",
    heading: "Meet Sage, your AI coach",
    body: "Once your instructor says yes, ask Sage about goals, forms or jobs. Sage is a computer program, not a person, and can be wrong, so check big things with your instructor.",
    icon: ChatCircleDots,
  },
  {
    id: "learning",
    route: "/learning",
    heading: "Learn and earn certificates",
    body: "Once your instructor says yes, your classes and learning sites are on the Learning page. When you pass a test, claim your badge and add your certificate on that page.",
    icon: GraduationCap,
  },
  {
    id: "portfolio",
    route: "/portfolio",
    heading: "Build your portfolio",
    body: "Once your instructor says yes to orientation, use the Portfolio page to build your resume and keep your work. You can show it to a boss or print your resume.",
    icon: Briefcase,
  },
  {
    id: "jobs",
    route: "/career",
    heading: "Get ready for work",
    body: "Earn your Ready to Work certificate to show you can work. Once your instructor says yes to orientation and you have a goal, find jobs on the Career page.",
    icon: Handshake,
  },
];
