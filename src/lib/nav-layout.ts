import type { NavItem, NavPhase } from "./nav-progression";
import { getVisibleNavItems, getVisibleSecondaryNavItems } from "./nav-items";

/**
 * The places NavBar draws a menu: the desktop sidebar (a main list and, for
 * students, a lower list under a divider), the phone bottom bar (two tabs, the
 * Sage button, then a third tab), and the phone More sheet.
 */
export interface NavLayout {
  sidebarMain: NavItem[];
  sidebarLower: NavItem[];
  /** The two tabs before the Sage button. */
  phoneBar: NavItem[];
  /** The tab after the Sage button. */
  phoneLearning: NavItem | undefined;
  moreSheet: NavItem[];
}

/** Hrefs the student phone bar already shows, so the More sheet leaves them out. */
const STUDENT_PHONE_BAR_HREFS = new Set(["/dashboard", "/goals", "/learning"]);

export function studentNavLayout(phase: NavPhase, orientationComplete?: boolean): NavLayout {
  const sidebarMain = getVisibleNavItems(phase, orientationComplete);
  const sidebarLower = getVisibleSecondaryNavItems(phase, orientationComplete);
  const all = [...sidebarMain, ...sidebarLower];
  return {
    sidebarMain,
    sidebarLower,
    phoneBar: all.slice(0, 2),
    phoneLearning: all.find((item) => item.href === "/learning"),
    moreSheet: all.filter((item) => !STUDENT_PHONE_BAR_HREFS.has(item.href)),
  };
}

/** Staff have one list: the first three go on the phone bar, the rest in More. */
export function staffNavLayout(items: NavItem[]): NavLayout {
  return {
    sidebarMain: items,
    sidebarLower: [],
    phoneBar: items.slice(0, 2),
    phoneLearning: items[2],
    moreSheet: items.slice(3),
  };
}
