import { describe, it } from "node:test";
import assert from "node:assert/strict";

import type { NavItem, NavPhase } from "./nav-progression";
import { staffNavLayout, studentNavLayout, type NavLayout } from "./nav-layout";
import { ADMIN_NAV_ITEMS, COORDINATOR_ITEMS, STAFF_ITEMS } from "../components/ui/NavBar";

const hrefs = (items: NavItem[]) => items.map((item) => item.href);

const PHASES: NavPhase[] = [1, 2, 3];
const LOWER = ["/vision-board", "/files", "/memory", "/help"];
/** Main-menu items each phase adds after Home and Goals, Orientation aside. */
const MAIN_AFTER_GOALS: Record<NavPhase, string[]> = {
  1: ["/learning"],
  2: ["/learning", "/portfolio"],
  3: ["/learning", "/portfolio", "/career", "/appointments"],
};

/** Every place a student can see a link, sidebar and phone together. */
function placesOf(layout: NavLayout, href: string): string[] {
  const places: string[] = [];
  if (layout.sidebarMain.some((item) => item.href === href)) places.push("sidebar main");
  if (layout.sidebarLower.some((item) => item.href === href)) places.push("sidebar lower");
  return places;
}

// FS7 put unfinished Orientation third in the main menu; SH2 reworked how NavBar
// draws that menu. This pins what a student sees in each place NavBar draws it.
describe("studentNavLayout: orientation unfinished", () => {
  for (const phase of PHASES) {
    const layout = studentNavLayout(phase, false);

    it(`phase ${phase}: the phone bar holds Home and Goals, with Learning beside Sage`, () => {
      assert.deepEqual(hrefs(layout.phoneBar), ["/dashboard", "/goals"]);
      assert.equal(layout.phoneLearning?.href, "/learning");
    });

    it(`phase ${phase}: Orientation is first in the More sheet`, () => {
      assert.deepEqual(hrefs(layout.moreSheet), [
        "/orientation",
        ...MAIN_AFTER_GOALS[phase].filter((href) => href !== "/learning"),
        ...LOWER,
      ]);
    });

    it(`phase ${phase}: Orientation is third in the sidebar's main list and not in the lower list`, () => {
      assert.deepEqual(hrefs(layout.sidebarMain), ["/dashboard", "/goals", "/orientation", ...MAIN_AFTER_GOALS[phase]]);
      assert.deepEqual(hrefs(layout.sidebarLower), LOWER);
      assert.deepEqual(placesOf(layout, "/orientation"), ["sidebar main"]);
    });

    it(`phase ${phase}: nothing on the phone bar is repeated in the More sheet`, () => {
      const onBar = [...hrefs(layout.phoneBar), layout.phoneLearning?.href];
      assert.ok(!layout.moreSheet.some((item) => onBar.includes(item.href)));
    });
  }
});

describe("studentNavLayout: orientation done", () => {
  for (const phase of PHASES) {
    const layout = studentNavLayout(phase, true);

    it(`phase ${phase}: the phone bar is unchanged`, () => {
      assert.deepEqual(hrefs(layout.phoneBar), ["/dashboard", "/goals"]);
      assert.equal(layout.phoneLearning?.href, "/learning");
    });

    it(`phase ${phase}: Orientation is last in the More sheet, after the lower menu`, () => {
      assert.deepEqual(hrefs(layout.moreSheet), [
        ...MAIN_AFTER_GOALS[phase].filter((href) => href !== "/learning"),
        ...LOWER,
        "/orientation",
      ]);
    });

    it(`phase ${phase}: Orientation is in the sidebar's lower list only`, () => {
      assert.deepEqual(hrefs(layout.sidebarMain), ["/dashboard", "/goals", ...MAIN_AFTER_GOALS[phase]]);
      assert.deepEqual(hrefs(layout.sidebarLower), [...LOWER, "/orientation"]);
      assert.deepEqual(placesOf(layout, "/orientation"), ["sidebar lower"]);
    });
  }
});

// Staff menus are not touched by FS7. These are the expressions NavBar used
// inline before the split moved into nav-layout.ts.
describe("staffNavLayout keeps each staff menu as it was", () => {
  const lists: Array<[string, NavItem[]]> = [
    ["teacher", STAFF_ITEMS],
    ["coordinator", COORDINATOR_ITEMS],
    ["admin", ADMIN_NAV_ITEMS],
  ];
  for (const [role, items] of lists) {
    it(role, () => {
      const layout = staffNavLayout(items);
      assert.deepEqual(layout.sidebarMain, items);
      assert.deepEqual(layout.sidebarLower, []);
      assert.deepEqual(layout.phoneBar, items.slice(0, 2));
      assert.equal(layout.phoneLearning, items[2]);
      assert.deepEqual(layout.moreSheet, items.slice(3));
    });
  }
});
