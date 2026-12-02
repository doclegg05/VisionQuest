import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { ROUTE_SEGMENTS } from "@/lib/route-segments.generated";
import { STUDENT_NAV_ITEMS } from "@/lib/nav-items";
import { PLAIN_LANGUAGE_IDEAL_GRADE, assessReadability } from "@/lib/sage/readability";
import { TOUR_STOPS } from "./tour-stops";

/**
 * The welcome tour's stops (FS2, decision V1). The order is the order a new
 * student lives the program in, and the tour ends at orientation, so the
 * list itself is the product decision these tests pin.
 */

const STUDENT_APP = path.join(process.cwd(), "src", "app", "(student)");

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

describe("TOUR_STOPS", () => {
  it("has at most six stops", () => {
    assert.ok(TOUR_STOPS.length > 0 && TOUR_STOPS.length <= 6, `got ${TOUR_STOPS.length}`);
  });

  it("walks the program in the order a student lives it, starting with orientation", () => {
    assert.deepEqual(
      TOUR_STOPS.map((stop) => stop.route),
      ["/orientation", "/career", "/chat", "/learning", "/portfolio", "/career"],
    );
  });

  it("gives every stop a unique id", () => {
    // Two stops may describe the same page (career discovery and job search
    // both live on Career); the id, not the route, tells them apart.
    const ids = TOUR_STOPS.map((stop) => stop.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("gives every stop one heading and exactly two short sentences", () => {
    for (const stop of TOUR_STOPS) {
      assert.ok(stop.heading.trim().length > 0, `${stop.id} has no heading`);
      const parts = sentences(stop.body);
      assert.equal(parts.length, 2, `${stop.id} body should be two sentences: ${stop.body}`);
      for (const part of parts) {
        assert.ok(part.split(/\s+/).length <= 20, `${stop.id} sentence is too long: ${part}`);
      }
    }
  });

  it("gives every stop a drawn icon component, not an emoji", () => {
    for (const stop of TOUR_STOPS) {
      assert.notEqual(typeof stop.icon, "string", `${stop.id} icon should be a component`);
      assert.ok(stop.icon, `${stop.id} has no icon`);
    }
  });

  it("tells the student that Sage is a computer program, not a person, and can be wrong", () => {
    const sage = TOUR_STOPS.find((stop) => stop.route === "/chat");
    assert.ok(sage, "no stop describes Sage");
    assert.match(sage.heading, /\bAI\b/, "the heading names Sage as an AI");
    assert.match(sage.body, /computer program/i);
    assert.match(sage.body, /not a person/i);
    assert.match(sage.body, /mistake|wrong/i);
  });

  it("says what orientation is, and that the instructor's approval opens the rest", () => {
    const first = TOUR_STOPS[0];
    assert.match(first.body, /comes first/i);
    assert.match(first.body, /forms/i);
    assert.match(first.body, /how SPOKES works/i);
    // FS10: the instructor's approval opens the rest of the app.
    assert.match(first.body, /When your instructor says yes, the rest of VisionQuest opens/);
  });

  it("says when a page opens if a new student's menu does not show it yet", () => {
    const later = STUDENT_NAV_ITEMS.filter((item) => item.phase > 1);
    assert.ok(later.length > 0, "the phased menu has pages that open later");
    for (const stop of TOUR_STOPS) {
      for (const item of later) {
        if (!stop.body.includes(`${item.label} page`)) continue;
        assert.match(
          stop.body,
          /instructor says yes to orientation/i,
          `${stop.id} names the ${item.label} page without saying it opens after orientation`,
        );
      }
    }
  });

  it("points each stop at the page its words name", () => {
    for (const stop of TOUR_STOPS) {
      const named = STUDENT_NAV_ITEMS.filter((item) => stop.body.includes(`${item.label} page`));
      for (const item of named) {
        assert.equal(stop.route, item.href, `${stop.id} names the ${item.label} page but routes to ${stop.route}`);
      }
    }
  });

  it("introduces Sage the first time Sage is named", () => {
    const firstMention = TOUR_STOPS.find((stop) => /\bSage\b/.test(stop.body));
    assert.ok(firstMention, "no stop names Sage");
    assert.match(firstMention.body, /Sage, (the|your) coach/);
  });

  it("makes no claim a page does not back today", () => {
    for (const stop of TOUR_STOPS) {
      // Career discovery does not write into the Education and Career Plan yet.
      assert.doesNotMatch(stop.body, /Education and Career Plan/i, stop.id);
      // The student reads this on the tour, not on the page it describes.
      assert.doesNotMatch(stop.body, /kept here|\bhere\b/i, stop.id);
    }
    const portfolio = TOUR_STOPS.find((stop) => stop.route === "/portfolio");
    assert.ok(portfolio);
    assert.match(portfolio.body, /Portfolio page/);
    // The Portfolio has a resume builder and print, but no interview practice.
    assert.doesNotMatch(portfolio.body, /interview/i);
  });

  it("names a live student route behind every stop", () => {
    for (const stop of TOUR_STOPS) {
      const segments = stop.route.split("/").filter(Boolean);
      assert.ok(segments.length > 0, `${stop.id} route is empty`);
      for (const segment of segments) {
        assert.ok(
          ROUTE_SEGMENTS.includes(segment),
          `${stop.id}: "${segment}" is not a route segment under src/app`,
        );
      }
      const page = path.join(STUDENT_APP, ...segments, "page.tsx");
      assert.ok(existsSync(page), `${stop.id}: no student page at ${page}`);
    }
  });

  it("reads at or below a sixth-grade level", () => {
    for (const stop of TOUR_STOPS) {
      for (const text of [stop.heading, stop.body]) {
        const result = assessReadability(text, { maxGrade: PLAIN_LANGUAGE_IDEAL_GRADE });
        if (!result.scorable) continue;
        assert.ok(
          result.grade <= PLAIN_LANGUAGE_IDEAL_GRADE,
          `${stop.id} reads at grade ${result.grade.toFixed(1)}: ${text}`,
        );
      }
    }
  });
});

describe("TOUR_STOPS and FS10", () => {
  it("says Sage comes after the instructor says yes", () => {
    const sage = TOUR_STOPS.find((stop) => stop.id === "sage");
    assert.match(sage?.body ?? "", /^Once your instructor says yes, ask Sage/);
  });

  it("keeps the advice to check big things with the instructor", () => {
    const sage = TOUR_STOPS.find((stop) => stop.id === "sage");
    assert.match(sage?.body ?? "", /check big things with your instructor/);
  });

  it("says Learning opens once the instructor says yes, like the other stops", () => {
    const learning = TOUR_STOPS.find((stop) => stop.id === "learning");
    assert.match(learning?.body ?? "", /^Once your instructor says yes, /);
  });

  it("never says a page opens when orientation is merely done", () => {
    for (const stop of TOUR_STOPS) {
      assert.doesNotMatch(stop.body, /when orientation is done|after orientation,/i, stop.id);
    }
  });
});
