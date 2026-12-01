import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { fillMessageBox } from "./fill-message-box";

// One way to put text in the message box, used by slash commands and starter
// chips (FS5): the text replaces what is there, focus moves to the box, and
// the caret goes to the end so the student keeps typing.

// Node has no requestAnimationFrame; a test that needs one installs it.
type Rafable = { requestAnimationFrame?: (cb: () => void) => number };
afterEach(() => {
  delete (globalThis as Rafable).requestAnimationFrame;
});

function fakeTextarea() {
  const calls: string[] = [];
  const el = {
    focus: () => calls.push("focus"),
    setSelectionRange: (start: number, end: number) => calls.push(`caret ${start}-${end}`),
  };
  return { el, calls };
}

describe("fillMessageBox", () => {
  it("replaces the text, then focuses the box with the caret at the end", () => {
    const frames: Array<() => void> = [];
    (globalThis as Rafable).requestAnimationFrame = (cb) => frames.push(cb);
    const set: string[] = [];
    const { el, calls } = fakeTextarea();

    fillMessageBox(el, "Help me set a new goal for ", (text) => set.push(text));

    assert.deepEqual(set, ["Help me set a new goal for "]);
    assert.deepEqual(calls, [], "focus waits for the next frame, after React shows the text");
    frames.forEach((frame) => frame());
    assert.deepEqual(calls, ["focus", "caret 27-27"]);
  });

  it("still sets the text when the box is not on the page", () => {
    const set: string[] = [];
    fillMessageBox(null, "/goals ", (text) => set.push(text));
    assert.deepEqual(set, ["/goals "]);
  });
});
