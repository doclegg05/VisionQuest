import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pointerMoved } from "./pointer-moved";

// A list scrolled under a resting pointer gets mouse events with the pointer where it was. Those
// must not take the highlight from the keyboard (PR #325's CI: ArrowUp from the first command
// landed one above whatever row had scrolled under the pointer).
describe("pointerMoved", () => {
  it("is true for the first pointer event", () => {
    assert.equal(pointerMoved(null, { x: 10, y: 20 }), true);
  });

  it("is false when the pointer is where it was", () => {
    assert.equal(pointerMoved({ x: 10, y: 20 }, { x: 10, y: 20 }), false);
  });

  it("is true when the pointer went anywhere else", () => {
    assert.equal(pointerMoved({ x: 10, y: 20 }, { x: 10, y: 21 }), true);
    assert.equal(pointerMoved({ x: 10, y: 20 }, { x: 11, y: 20 }), true);
  });
});
