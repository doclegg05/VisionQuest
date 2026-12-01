import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { fillMessageBox, textAfterClosingCommands } from "./fill-message-box";

// One way to put text in the message box, used by slash commands and starter
// chips (FS5): the text replaces what is there, focus moves to the box, the
// caret goes to the end so the student keeps typing, and the box grows to show
// the text. The first test changed in the SH3 review (focus moved into the tap).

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
  // SH3 review: iOS opens the keyboard only for a focus made inside the tap itself, so focus is
  // immediate. The caret and the box height wait a frame, until React has shown the new text.
  it("focuses the box at once, then puts the caret at the end and fits the box to the text", () => {
    const frames: Array<() => void> = [];
    (globalThis as Rafable).requestAnimationFrame = (cb) => frames.push(cb);
    const set: string[] = [];
    const { el, calls } = fakeTextarea();

    fillMessageBox(el, "Help me set a new goal for ", (text) => set.push(text), () => calls.push("fit"));

    assert.deepEqual(set, ["Help me set a new goal for "]);
    assert.deepEqual(calls, ["focus"], "focus happens in the tap, before any frame");
    frames.forEach((frame) => frame());
    assert.deepEqual(calls, ["focus", "caret 27-27", "fit"]);
  });

  it("still sets the text when the box is not on the page", () => {
    const set: string[] = [];
    fillMessageBox(null, "/goals ", (text) => set.push(text));
    assert.deepEqual(set, ["/goals "]);
  });
});

// SH3: closing the command list without choosing (Close, or Escape) must not
// leave a lone "/" to be sent as a message. Anything else typed stays.
describe("textAfterClosingCommands", () => {
  it("clears a box that holds only the slash", () => {
    assert.equal(textAfterClosingCommands("/"), "");
    assert.equal(textAfterClosingCommands(" / "), "");
  });

  it("keeps anything else", () => {
    assert.equal(textAfterClosingCommands("/goal"), "/goal");
    assert.equal(textAfterClosingCommands("Help me / plan"), "Help me / plan");
    assert.equal(textAfterClosingCommands(""), "");
  });
});
