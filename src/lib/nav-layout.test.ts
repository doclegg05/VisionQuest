import { describe, it } from "node:test";
import assert from "node:assert/strict";

import type { NavItem, NavPhase } from "./nav-progression";
import {
  MORE_BUTTON_LABEL,
  currentNavHref,
  isMoreSheetCurrent,
  moreButtonLabel,
  phoneTabLabel,
  staffNavLayout,
  studentNavLayout,
  type NavLayout,
} from "./nav-layout";
import { ADMIN_NAV_ITEMS, COORDINATOR_ITEMS, STAFF_ITEMS } from "../components/ui/NavBar";
import { getRoleSettingsPath } from "./role-home";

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

// The phone More button shows as current when the open page is one of the
// More sheet's links, by the same rule the links use: the longest menu href
// that is the path or a parent of it.
describe("isMoreSheetCurrent", () => {
  const extras = ["/settings", "/teacher/settings", "/chat", "/teacher/chat", "/admin/chat"];
  const cases: Array<[string, NavLayout, string, boolean]> = [
    ["student, orientation unfinished, on Orientation", studentNavLayout(1, false), "/orientation", true],
    ["student, orientation unfinished, a page under Orientation", studentNavLayout(1, false), "/orientation/forms/abc", true],
    ["student, orientation done, on the Orientation archive", studentNavLayout(3, true), "/orientation", true],
    ["student, a page under Portfolio", studentNavLayout(2, false), "/portfolio/resume", true],
    ["student, Help in the lower list", studentNavLayout(1, false), "/help", true],
    ["student, Goals on the bar", studentNavLayout(1, false), "/goals", false],
    ["student, Learning on the bar", studentNavLayout(3, true), "/learning/courses", false],
    ["student, Sage", studentNavLayout(1, false), "/chat", false],
    ["student, a page in no menu", studentNavLayout(1, false), "/intake", false],
    ["student, Portfolio before phase 2 unlocks it", studentNavLayout(1, false), "/portfolio", false],
    ["teacher, Connect in the sheet", staffNavLayout(STAFF_ITEMS), "/teacher/connect", true],
    ["teacher, a page under Program Setup", staffNavLayout(STAFF_ITEMS), "/teacher/manage/jobs", true],
    ["teacher, a class page under Classes on the bar", staffNavLayout(STAFF_ITEMS), "/teacher/classes/abc", false],
    ["teacher, a student page under the roster on the bar", staffNavLayout(STAFF_ITEMS), "/teacher/students/abc", false],
    ["admin, Benchmarks in the sheet", staffNavLayout(ADMIN_NAV_ITEMS), "/teacher/admin/benchmarks", true],
    ["admin, Admin on the bar", staffNavLayout(ADMIN_NAV_ITEMS), "/admin", false],
    ["coordinator, a page in no menu", staffNavLayout(COORDINATOR_ITEMS), "/coordinator/regions", false],
  ];
  for (const [name, layout, pathname, expected] of cases) {
    const settingsHref = settingsHrefFor(name);
    it(`${name} (${pathname}): ${expected ? "current" : "not current"}`, () => {
      assert.equal(isMoreSheetCurrent(pathname, layout, extras, settingsHref), expected);
    });
    it(`${name} (${pathname}): the mark and the name agree`, () => {
      expectMarkAndNameAgree(pathname, layout, extras, settingsHref);
    });
  }

  it("matches the deepest menu href, as the links do", () => {
    assert.equal(currentNavHref("/teacher/classes/abc", ["/teacher", "/teacher/classes"]), "/teacher/classes");
    assert.equal(currentNavHref("/teacherx", ["/teacher"]), undefined);
    assert.equal(currentNavHref("/teacher", ["/teacher", "/teacher/classes"]), "/teacher");
  });
});

// The More button's accessible name says which page is open when that page
// lives in its sheet, since a button cannot carry aria-current="page".
describe("moreButtonLabel", () => {
  const extras = ["/settings", "/teacher/settings", "/chat", "/teacher/chat", "/admin/chat"];
  const plain = MORE_BUTTON_LABEL;
  const on = (label: string) => `${plain}, you are on ${label}`;
  const cases: Array<[string, NavLayout, string, string | null, string]> = [
    ["student, Orientation unfinished", studentNavLayout(1, false), "/orientation", "/settings", on("Orientation")],
    ["student, a page under Orientation", studentNavLayout(1, false), "/orientation/forms/abc", "/settings", on("Orientation")],
    ["student, a page under Portfolio", studentNavLayout(2, false), "/portfolio/resume", "/settings", on("Portfolio")],
    ["student, Goals on the bar", studentNavLayout(1, false), "/goals", "/settings", plain],
    ["student, Learning on the bar", studentNavLayout(3, true), "/learning", "/settings", plain],
    ["student, a page in no menu", studentNavLayout(1, false), "/intake", "/settings", plain],
    ["student, Settings", studentNavLayout(1, false), "/settings", "/settings", on("Settings")],
    ["teacher, Connect in the sheet", staffNavLayout(STAFF_ITEMS), "/teacher/connect", "/teacher/settings", on("Connect")],
    ["teacher, a page under AI Review", staffNavLayout(STAFF_ITEMS), "/teacher/failed-extractions/x", "/teacher/settings", on("AI Review")],
    ["teacher, the roster on the bar", staffNavLayout(STAFF_ITEMS), "/teacher/students/abc", "/teacher/settings", plain],
    ["teacher, Settings", staffNavLayout(STAFF_ITEMS), "/teacher/settings", "/teacher/settings", on("Settings")],
    ["admin, Settings", staffNavLayout(ADMIN_NAV_ITEMS), "/teacher/settings", "/teacher/settings", on("Settings")],
    ["admin, Benchmarks in the sheet", staffNavLayout(ADMIN_NAV_ITEMS), "/teacher/admin/benchmarks", "/teacher/settings", on("Benchmarks")],
    ["coordinator, no Settings drawn, on a settings path", staffNavLayout(COORDINATOR_ITEMS), "/teacher/settings", null, plain],
    ["coordinator, a page in no menu", staffNavLayout(COORDINATOR_ITEMS), "/coordinator/regions", null, plain],
  ];
  for (const [name, layout, pathname, settingsHref, expected] of cases) {
    it(`${name} (${pathname})`, () => {
      assert.equal(moreButtonLabel(pathname, layout, extras, settingsHref), expected);
    });
    it(`${name} (${pathname}): the mark and the name agree`, () => {
      expectMarkAndNameAgree(pathname, layout, extras, settingsHref);
    });
  }

  it("keeps the plain name as its start, so a search by that name finds it in both states", () => {
    assert.equal(plain, "More navigation options");
    assert.ok(moreButtonLabel("/orientation", studentNavLayout(1, false), extras, "/settings").startsWith(plain));
  });
});


/** The Settings link a role's More sheet draws, read from the case name's leading role. */
function settingsHrefFor(caseName: string): string | null {
  return getRoleSettingsPath(caseName.split(",")[0]);
}

/** The More button is marked exactly when its name says which page is open. */
function expectMarkAndNameAgree(
  pathname: string,
  layout: NavLayout,
  extras: readonly string[],
  settingsHref: string | null,
): void {
  const marked = isMoreSheetCurrent(pathname, layout, extras, settingsHref);
  const named = moreButtonLabel(pathname, layout, extras, settingsHref).length > MORE_BUTTON_LABEL.length;
  assert.equal(marked, named, `marked=${marked} named=${named}`);
}

// On a Settings page, a role whose sheet draws Settings sees More both marked
// and named; a coordinator's sheet draws no Settings, so neither.
describe("Settings: the More button's mark and name agree for each role", () => {
  const extras = ["/settings", "/teacher/settings", "/chat", "/teacher/chat", "/admin/chat"];
  const roles: Array<[string, NavLayout, boolean]> = [
    ["student", studentNavLayout(1, false), true],
    ["teacher", staffNavLayout(STAFF_ITEMS), true],
    ["admin", staffNavLayout(ADMIN_NAV_ITEMS), true],
    ["coordinator", staffNavLayout(COORDINATOR_ITEMS), false],
  ];
  for (const [role, layout, drawsSettings] of roles) {
    const settingsHref = getRoleSettingsPath(role);
    const pathname = settingsHref ?? "/teacher/settings";
    it(`${role} on ${pathname}: ${drawsSettings ? "marked and named" : "neither"}`, () => {
      assert.equal(isMoreSheetCurrent(pathname, layout, extras, settingsHref), drawsSettings);
      assert.equal(
        moreButtonLabel(pathname, layout, extras, settingsHref),
        drawsSettings ? `${MORE_BUTTON_LABEL}, you are on Settings` : MORE_BUTTON_LABEL,
      );
    });
  }
});

// The phone tab bar holds five tabs at 320px with text at 150% (PR #325's CI). A tab label with a
// space wraps, and a wrapped label made the teacher's bar taller than the chat page leaves room for.
// Every tab label on every role's phone bar is one word, so it stays on one row.
describe("phoneTabLabel: every phone bar tab is one word", () => {
  const layouts: Array<[string, NavLayout]> = [
    ["teacher", staffNavLayout(STAFF_ITEMS)],
    ["coordinator", staffNavLayout(COORDINATOR_ITEMS)],
    ["admin", staffNavLayout(ADMIN_NAV_ITEMS)],
    ...PHASES.flatMap((phase) => [
      [`student phase ${phase}`, studentNavLayout(phase, true)] as [string, NavLayout],
      [`student phase ${phase}, orientation unfinished`, studentNavLayout(phase, false)] as [string, NavLayout],
    ]),
  ];
  for (const [who, layout] of layouts) {
    it(who, () => {
      const tabs = [...layout.phoneBar, ...(layout.phoneLearning ? [layout.phoneLearning] : [])];
      for (const tab of tabs) assert.match(phoneTabLabel(tab), /^\S+$/, `${who}: ${tab.href}`);
    });
  }

  it("the teacher's roster tab reads Students on the phone and keeps its full name in the sidebar", () => {
    const roster = STAFF_ITEMS[0];
    assert.equal(phoneTabLabel(roster), "Students");
    assert.equal(roster.label, "Students & Classes");
  });
});
