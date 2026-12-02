import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { OrientationUnlockAnnouncer } from "./OrientationUnlockAnnouncer";

// FS10: the polite live region that says the app opened in place. It is in the
// page from the first render, empty, so a screen reader is already listening
// when the sentence arrives. The moment it fills (the locked flag turning false
// in the same mount) and Dismiss need effects and clicks, so those rules are
// tested in unlock-check.test.ts (nextUnlockNote, dismissUnlockNote).
describe("OrientationUnlockAnnouncer", () => {
  for (const locked of [true, false]) {
    it(`renders an empty polite status region on first render (locked: ${locked})`, () => {
      const html = renderToString(<OrientationUnlockAnnouncer locked={locked} />);
      assert.match(html, /<div><p role="status" aria-live="polite" class="sr-only"><\/p><\/div>/);
      assert.doesNotMatch(html, /Dismiss/, "no button before there is a note");
    });
  }
});
