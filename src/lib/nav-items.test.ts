import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  STUDENT_NAV_ITEMS,
  STUDENT_SECONDARY_NAV,
  getVisibleNavItems,
  getVisibleSecondaryNavItems,
} from "./nav-items";

describe("STUDENT_NAV_ITEMS", () => {
  it("keeps Sage and Orientation out of primary student nav", () => {
    assert.ok(!STUDENT_NAV_ITEMS.some((item) => item.href === "/chat"));
    assert.ok(!STUDENT_NAV_ITEMS.some((item) => item.href === "/orientation"));
  });

  it("starts with Home and Goals for the core student flow", () => {
    assert.equal(STUDENT_NAV_ITEMS[0]?.href, "/dashboard");
    assert.equal(STUDENT_NAV_ITEMS[1]?.href, "/goals");
  });

  it("exposes consolidated secondary nav items (Phase 4 chat-first redesign)", () => {
    const hrefs = STUDENT_SECONDARY_NAV.map((item) => item.href);
    // Resources merged into Learning; Files presented as "Documents"; Sage
    // Memory added as the student's window into what Sage remembers about
    // them; Help added so a dead end always has a human exit even when
    // Sage is down.
    assert.deepEqual(hrefs, ["/vision-board", "/files", "/memory", "/help"]);
  });

  it("always offers a Help entry with an icon, even before orientation completes", () => {
    const help = getVisibleSecondaryNavItems(1, false).find((item) => item.href === "/help");
    assert.ok(help, "Help must be visible in phase 1, before orientation is done");
    assert.equal(help?.label, "Help");
    assert.ok(help?.icon, "Help entry must carry an icon");
  });

  it("adds the orientation archive to secondary nav only after completion", () => {
    const before = getVisibleSecondaryNavItems(3, false).map((item) => item.href);
    assert.ok(!before.includes("/orientation"));
    const after = getVisibleSecondaryNavItems(3, true).map((item) => item.href);
    assert.ok(after.includes("/orientation"));
  });

  it("leaves Orientation out of the main menu once it is complete", () => {
    for (const phase of [1, 2, 3] as const) {
      const visible = getVisibleNavItems(phase, true);
      assert.ok(!visible.some((item) => item.href === "/orientation"), `phase ${phase}`);
    }
  });
});

// FS7: orientation is a new student's first job, so it is in the main menu
// while it is unfinished, and moves to the lower menu as an archive once done.
describe("Orientation in the menu while it is unfinished", () => {
  it("shows Orientation in the main menu for a brand-new student", () => {
    const visible = getVisibleNavItems(1, false);
    const orientation = visible.find((item) => item.href === "/orientation");
    assert.ok(orientation, "a new student must find Orientation in the menu");
    assert.equal(orientation?.label, "Orientation");
    assert.ok(orientation?.icon, "Orientation must carry an icon");
  });

  it("keeps Orientation in the main menu at every phase until it is complete", () => {
    for (const phase of [1, 2, 3] as const) {
      const hrefs = getVisibleNavItems(phase, false).map((item) => item.href);
      assert.ok(hrefs.includes("/orientation"), `phase ${phase}`);
    }
  });

  it("puts Orientation after Home and Goals, so the phone bar keeps Home and Goals", () => {
    // NavBar's phone bar takes the first two items (Home, Goals) and its More
    // sheet leaves those two and Learning out. Orientation third lands first
    // in the More sheet and drops nothing from the phone menu.
    const hrefs = getVisibleNavItems(1, false).map((item) => item.href);
    assert.deepEqual(hrefs.slice(0, 3), ["/dashboard", "/goals", "/orientation"]);
  });

  it("lists Orientation once: the main menu before completion, the lower menu after", () => {
    for (const complete of [false, true]) {
      const all = [...getVisibleNavItems(3, complete), ...getVisibleSecondaryNavItems(3, complete)];
      assert.equal(all.filter((item) => item.href === "/orientation").length, 1, `complete=${complete}`);
    }
    assert.ok(!getVisibleSecondaryNavItems(3, false).some((item) => item.href === "/orientation"));
    assert.ok(getVisibleSecondaryNavItems(3, true).some((item) => item.href === "/orientation"));
  });
});
