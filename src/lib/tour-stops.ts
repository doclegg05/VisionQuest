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
    body: "You do orientation first, with help from your instructor. When your instructor says it is done, the rest of VisionQuest opens.",
    icon: ClipboardText,
  },
  {
    id: "career",
    route: "/career",
    heading: "Find your career path",
    body: "Sage asks what you like and what you are good at. What you learn goes into your Education and Career Plan.",
    icon: Compass,
  },
  {
    id: "sage",
    route: "/chat",
    heading: "Meet Sage, your coach",
    body: "Ask Sage about your goals, forms, classes or jobs. Sage is an AI and can make mistakes, so check big things with your instructor.",
    icon: ChatCircleDots,
  },
  {
    id: "learning",
    route: "/learning",
    heading: "Learn and earn certificates",
    body: "Your classes and learning sites are on the Learning page. When you pass a test, claim your badge and add your certificate.",
    icon: GraduationCap,
  },
  {
    id: "portfolio",
    route: "/portfolio",
    heading: "Build your portfolio",
    body: "Your resume, your certificates and your interview practice are kept here. You can show it to a boss or print it.",
    icon: Briefcase,
  },
  {
    id: "jobs",
    route: "/jobs",
    heading: "Get ready for work",
    body: "Earn your Ready to Work certificate to show you are ready for a job. Then look for jobs and keep track of where you apply.",
    icon: Handshake,
  },
];
