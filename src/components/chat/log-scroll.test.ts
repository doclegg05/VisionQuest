import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createLogScroller, scrollLogToEnd, type ScrollableLog } from "./log-scroll";

// SH3 round 3: the conversation follows its newest content by moving only its
// own scroll position. A scrollIntoView on something inside the log would also
// move <main> on a phone (a scroll container there), smoothly, on every load.
// Then the message box area, the log's next sibling, is brought on screen with
// its bottom edge in view; that one is meant to move <main> or the window.

function fakeLog(scrollHeight = 900) {
  const calls: string[] = [];
  const boxArea = {
    scrollIntoView: (options?: ScrollIntoViewOptions) => calls.push(`box ${options?.block} ${options?.behavior}`),
  };
  const log: ScrollableLog & { scrollIntoView: () => void } = {
    scrollHeight,
    scrollTo: (options: ScrollToOptions) => calls.push(`log ${options.top} ${options.behavior}`),
    nextElementSibling: boxArea as unknown as Element,
    scrollIntoView: () => calls.push("log scrollIntoView"),
  };
  return { log, calls };
}

describe("scrollLogToEnd", () => {
  it("scrolls the log itself to its end, then brings the box area's bottom on screen", () => {
    const { log, calls } = fakeLog(900);
    scrollLogToEnd(log, "smooth");
    assert.deepEqual(calls, ["log 900 smooth", "box end smooth"]);
  });

  it("never asks the log, or anything in it, to scroll into view", () => {
    const { log, calls } = fakeLog();
    scrollLogToEnd(log, "instant");
    assert.ok(!calls.includes("log scrollIntoView"));
  });
});

describe("createLogScroller", () => {
  it("jumps on the first scroll (chat opening), then moves smoothly as messages arrive", () => {
    const { log, calls } = fakeLog(500);
    const scroller = createLogScroller(() => log, () => false);
    scroller.scrollToBottom();
    scroller.scrollToBottom();
    assert.deepEqual(calls, ["log 500 instant", "box end instant", "log 500 smooth", "box end smooth"]);
  });

  it("jumps again after a conversation is opened", () => {
    const { log, calls } = fakeLog(500);
    const scroller = createLogScroller(() => log, () => false);
    scroller.scrollToBottom();
    scroller.jumpNext();
    scroller.scrollToBottom();
    assert.deepEqual(calls.slice(2), ["log 500 instant", "box end instant"]);
  });

  it("never animates when the reader asks for reduced motion", () => {
    const { log, calls } = fakeLog(500);
    const scroller = createLogScroller(() => log, () => true);
    scroller.scrollToBottom();
    scroller.scrollToBottom();
    assert.ok(calls.every((call) => !call.includes("smooth")), calls.join(", "));
  });

  it("does nothing before the log is on the page", () => {
    const scroller = createLogScroller(() => null, () => false);
    assert.doesNotThrow(() => scroller.scrollToBottom());
  });
});
