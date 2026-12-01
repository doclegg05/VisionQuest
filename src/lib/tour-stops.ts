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
    body: "You do orientation with your instructor, and if they are busy you may have to wait. You can see this tour again on the Help page.",
    icon: ClipboardText,
  },
  {
    id: "career",
    route: "/career",
    heading: "Find your career path",
    body: "Sage, the coach in VisionQuest, asks what you like and what you are good at. Then the Career page shows jobs and career paths that fit you.",
    icon: Compass,
  },
  {
    id: "sage",
    route: "/chat",
    heading: "Meet Sage, your AI coach",
    body: "Ask Sage about goals, forms, classes or jobs, and check big things with your instructor. Sage is a computer program, not a person, so it can make mistakes.",
    icon: ChatCircleDots,
  },
  {
    id: "learning",
    route: "/learning",
    heading: "Learn and earn certificates",
    body: "Your classes and learning sites are on the Learning page. When you pass a test, claim your badge and add your certificate on that page.",
    icon: GraduationCap,
  },
  {
    id: "portfolio",
    route: "/portfolio",
    heading: "Build your portfolio",
    body: "On the Portfolio page you build your resume and keep your work and certificates. You can show it to a boss or print your resume.",
    icon: Briefcase,
  },
  {
    id: "jobs",
    route: "/jobs",
    heading: "Get ready for work",
    body: "Earn your Ready to Work certificate, and ask Sage to help you practice for interviews. Then look for jobs on the Career page and keep track of where you apply.",
    icon: Handshake,
  },
];
