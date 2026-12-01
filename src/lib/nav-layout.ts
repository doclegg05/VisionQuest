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

/**
 * The menu href that marks the open page as current: the longest href that is
 * the path itself or a parent of it, or undefined when no menu link matches.
 */
export function currentNavHref(pathname: string, hrefs: readonly string[]): string | undefined {
  const matches = hrefs.filter((href) => pathname === href || pathname.startsWith(href + "/"));
  if (matches.length === 0) return undefined;
  return matches.reduce((a, b) => (a.length >= b.length ? a : b));
}

/** Every href NavBar can mark current: the layout's lists plus the links drawn outside them. */
export function navHrefsFor(layout: NavLayout, extraHrefs: readonly string[]): string[] {
  return Array.from(
    new Set([...layout.sidebarMain.map((item) => item.href), ...layout.sidebarLower.map((item) => item.href), ...extraHrefs]),
  );
}

/** True when the open page is one of the More sheet's links, so the phone More button is current. */
export function isMoreSheetCurrent(pathname: string, layout: NavLayout, extraHrefs: readonly string[]): boolean {
  const current = currentNavHref(pathname, navHrefsFor(layout, extraHrefs));
  return current !== undefined && layout.moreSheet.some((item) => item.href === current);
}

/** The phone More button's accessible name when the open page is not in its sheet. */
export const MORE_BUTTON_LABEL = "More navigation options";

/** What the More sheet calls its Settings link. */
const SETTINGS_LABEL = "Settings";

/**
 * The More button's accessible name. A button cannot be aria-current, so when
 * the open page is one of the sheet's links, or the Settings link the sheet
 * also draws (`settingsHref`, null when the role has none), the name says so.
 * It always starts with MORE_BUTTON_LABEL.
 */
export function moreButtonLabel(
  pathname: string,
  layout: NavLayout,
  extraHrefs: readonly string[],
  settingsHref: string | null,
): string {
  const current = currentNavHref(pathname, navHrefsFor(layout, extraHrefs));
  if (current === undefined) return MORE_BUTTON_LABEL;
  const open = current === settingsHref ? SETTINGS_LABEL : layout.moreSheet.find((item) => item.href === current)?.label;
  return open ? `${MORE_BUTTON_LABEL}, you are on ${open}` : MORE_BUTTON_LABEL;
}
