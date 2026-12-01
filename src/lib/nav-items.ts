import {
  House,
  Target,
  BookOpen,
  Briefcase,
  Rocket,
  CalendarDots,
  ImageSquare,
  FolderOpen,
  ClipboardText,
  Lifebuoy,
  Brain,
} from "@phosphor-icons/react";
import type { NavItem, NavPhase } from "./nav-progression";

export const STUDENT_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: House, phase: 1 },
  { href: "/goals", label: "Goals", icon: Target, phase: 1 },
  { href: "/learning", label: "Learning", icon: BookOpen, phase: 1 },
  { href: "/portfolio", label: "Portfolio", icon: Briefcase, phase: 2 },
  { href: "/career", label: "Career", icon: Rocket, phase: 3 },
  { href: "/appointments", label: "Advising", icon: CalendarDots, phase: 3 },
];

// Phase 4 chat-first consolidation (user-approved 2026-06-09, supersedes the
// 2026-04-01 retention decision): Resources lives inside Learning now; Files
// is presented as "Documents" (Sage files chat uploads there). Orientation is
// in the main menu while it is unfinished (FS7: it is a new student's first
// job) and moves here, as a read-only archive of signed documents, once done.
/** Help. The secondary list and the locked menu (FS10) both draw it. */
export const HELP_NAV_ITEM: NavItem = { href: "/help", label: "Help", icon: Lifebuoy, phase: 1 };

export const STUDENT_SECONDARY_NAV: NavItem[] = [
  { href: "/vision-board", label: "Vision Board", icon: ImageSquare, phase: 1 },
  { href: "/files", label: "Documents", icon: FolderOpen, phase: 1 },
  // The data subject's window into Sage's memory of them — mirrors the
  // staff governance surface (MemoryInspectorPanel on Student Detail).
  { href: "/memory", label: "Sage Memory", icon: Brain, phase: 1 },
  // Give every dead end a human exit: Help is always reachable, even when
  // Sage (the designed help channel) is the thing that's down.
  HELP_NAV_ITEM,
];

export const ORIENTATION_NAV_ITEM: NavItem = {
  href: "/orientation",
  label: "Orientation",
  icon: ClipboardText,
  phase: 1,
};

const ORIENTATION_ITEM = ORIENTATION_NAV_ITEM;

/**
 * Where unfinished Orientation sits in the main menu: after Home and Goals.
 * NavBar's phone bar shows the first two items and its More sheet leaves out
 * Home, Goals and Learning, so third is the earliest place that keeps Goals
 * on the phone and puts Orientation first in the More sheet.
 */
const ORIENTATION_MAIN_MENU_INDEX = 2;

export function getVisibleNavItems(
  phase: NavPhase,
  orientationComplete?: boolean,
): NavItem[] {
  const items = STUDENT_NAV_ITEMS.filter((item) => item.phase <= phase);
  if (orientationComplete) return items;
  return [
    ...items.slice(0, ORIENTATION_MAIN_MENU_INDEX),
    ORIENTATION_ITEM,
    ...items.slice(ORIENTATION_MAIN_MENU_INDEX),
  ];
}

export function getVisibleSecondaryNavItems(
  phase: NavPhase,
  orientationComplete?: boolean,
): NavItem[] {
  const items = STUDENT_SECONDARY_NAV.filter((item) => item.phase <= phase);
  return orientationComplete ? [...items, ORIENTATION_ITEM] : items;
}
