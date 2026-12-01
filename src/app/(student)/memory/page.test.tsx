import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import { mockStudentSession } from "@/lib/test-helpers";

// The page calls the FS10 guard first; an approved student passes it.
mock.module("@/lib/auth", { exports: { getSession: async () => mockStudentSession() } });

let MemoryPage: (typeof import("./page"))["default"];
before(async () => {
  MemoryPage = (await import("./page")).default;
});

describe("MemoryPage", () => {
  it("tells the student their teacher can see and fix these notes, without the vague 'already ... every student' framing", async () => {
    const html = renderToString(await MemoryPage());
    assert.ok(html.includes("Your teacher can see these notes too"));
    assert.ok(html.includes("they can fix it or"));
    assert.ok(!html.includes("Teachers can already see and correct these notes"));
  });

  it("gives a real 44px affordance to book time with the teacher, next to the correction prose", async () => {
    const html = renderToString(await MemoryPage());
    assert.match(html, /href="\/appointments"/);
    assert.ok(html.includes("Book time with your teacher"));

    // The link itself (not just something elsewhere on the page) carries the
    // 44px touch target — isolate the <a href="/appointments" ...> tag and
    // check its own class list.
    const anchorMatch = html.match(/<a [^>]*href="\/appointments"[^>]*>/);
    assert.ok(anchorMatch, "expected an <a href=\"/appointments\"> tag");
    assert.ok(anchorMatch![0].includes("min-h-11"), anchorMatch![0]);
  });
});
