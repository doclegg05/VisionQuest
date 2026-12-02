import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";

import OrientationWelcomeVideo, { announceWelcomeVideoCompleted } from "./OrientationWelcomeVideo";
import { WELCOME_VIDEO_COMPLETED_EVENT } from "./orientation-end-state";

describe("OrientationWelcomeVideo transcript", () => {
  it("does not claim the video says 'tap my symbol' — that scene was cut (commit 0276a2b)", () => {
    // The mp4 and the VTT both dropped this cue on 2026-07-31 when the
    // "symbol scene" was removed from the video (git show 0276a2b removed
    // the 00:44.550-->00:49.720 cue and re-encoded the mp4, 36.9MB->34.6MB).
    // The on-page transcript kept the sentence through the later
    // readability rewrite (33526e3), so it described audio that no longer
    // exists. Regression guard for that exact drift class.
    const html = renderToString(<OrientationWelcomeVideo />);
    assert.ok(
      !html.includes("tap my symbol"),
      "the on-page transcript still claims audio the video no longer contains",
    );
  });

  it("the shipped VTT has no cue for the removed 'tap my symbol' line either", () => {
    // Cross-checks the fix against the actual caption file, not just the
    // component: both must agree the video no longer says this.
    const vtt = readFileSync(
      join(process.cwd(), "public", "media", "sage-welcome-orientation-captions-v1.vtt"),
      "utf8",
    );
    assert.ok(!vtt.includes("tap my symbol"));
  });
});

// FS7: the wizard learns from this component when the video's completion is
// saved, and the wizard's "Go to the video" link lands on a focusable section
// below the phone's fixed top bar.
describe("OrientationWelcomeVideo and the wizard", () => {
  it("announces the saved completion on the event the wizard listens for", () => {
    const target = new EventTarget();
    let heard = 0;
    target.addEventListener(WELCOME_VIDEO_COMPLETED_EVENT, () => { heard += 1; });
    announceWelcomeVideoCompleted(target);
    assert.equal(heard, 1);
  });

  it("is a focusable section with a scroll margin, at the id the wizard links to", () => {
    const html = renderToString(<OrientationWelcomeVideo />);
    assert.match(html, /<section[^>]*id="orientation-welcome-video"[^>]*>/);
    const section = html.match(/<section[^>]*>/)?.[0] ?? "";
    assert.match(section, /tabindex="-1"/);
    assert.match(section, /scroll-mt-28/);
  });

  it("no longer posts orientation completion itself: the wizard saves it once", () => {
    const source = readFileSync(join(process.cwd(), "src/components/orientation/OrientationWelcomeVideo.tsx"), "utf8");
    assert.ok(!source.includes("/api/orientation/complete"));
  });
});
