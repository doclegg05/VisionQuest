import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createLogScroller, scrollWithFallback, type ScrollableLog } from "./log-scroll";

// SH3: how the conversation follows its newest content. The log moves only its
// own scroll position; the page (<main> on a phone, the window on a desktop) is
// moved only to bring the message box on screen, and only when chat opens, a
// conversation opens, or the reader sends. A reply streaming in moves only the
// log, and only while the reader is at its end.

interface FakeLog extends ScrollableLog {
  calls: string[];
}

function fakeLog({ scrollHeight = 900, clientHeight = 300, scrollTop = 0 } = {}): FakeLog {
  const calls: string[] = [];
  const log: FakeLog = {
    calls,
    scrollHeight,
    clientHeight,
    scrollTop,
    scrollTo(options: ScrollToOptions) {
      calls.push(`log ${options.top} ${options.behavior}`);
      // A jump lands at once; a smooth scroll starts later and only moves down (see the last arrival test).
      if (options.behavior !== "smooth") log.scrollTop = Math.min(options.top ?? 0, Math.max(0, log.scrollHeight - log.clientHeight));
    },
    nextElementSibling: {
      scrollIntoView: (options?: ScrollIntoViewOptions) => calls.push(`box ${options?.block} ${options?.behavior}`),
    } as unknown as Element,
  };
  return log;
}

function scroller(log: FakeLog, { messages = true, reduced = false } = {}) {
  return createLogScroller({ getLog: () => log, hasMessages: () => messages, reducedMotion: () => reduced });
}

describe("createLogScroller: chat opening", () => {
  it("puts an empty conversation at its top, so the starter chips show, and brings the box on screen", () => {
    const log = fakeLog();
    scroller(log, { messages: false }).follow();
    assert.deepEqual(log.calls, ["log 0 instant", "box nearest instant"]);
  });

  it("goes back to the top for a new chat after a long conversation", () => {
    const log = fakeLog();
    let messages = true;
    const s = createLogScroller({ getLog: () => log, hasMessages: () => messages, reducedMotion: () => false });
    s.follow(); // the long conversation, at its end
    messages = false; // New chat clears it
    s.jumpNext();
    s.follow();
    assert.deepEqual(log.calls.slice(2), ["log 0 instant", "box nearest instant"]);
    assert.equal(log.scrollTop, 0);
  });

  it("jumps a conversation with messages to its end, then brings the box on screen", () => {
    const log = fakeLog();
    scroller(log).follow();
    assert.deepEqual(log.calls, ["log 900 instant", "box nearest instant"]);
  });

  it("jumps again when another conversation is opened", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow();
    s.jumpNext();
    s.follow();
    assert.deepEqual(log.calls.slice(2), ["log 900 instant", "box nearest instant"]);
  });
});

describe("createLogScroller: existing replies grow", () => {
  it("keeps the end in view without moving the page, and respects a subsequent small scroll up", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow();
    log.calls.length = 0;
    log.scrollHeight += 88;
    s.syncLayout();
    assert.deepEqual(log.calls, ["log 988 instant"]);
    log.scrollTop -= 12;
    s.noteScroll();
    log.scrollHeight += 44;
    s.syncLayout();
    assert.deepEqual(log.calls, ["log 988 instant"]);
  });

  it("leaves an opening, pending send and empty conversation alone", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.syncLayout();
    assert.deepEqual(log.calls, []);
    s.follow();
    s.sendNext();
    s.syncLayout();
    s.follow();
    assert.deepEqual(log.calls.slice(2), ["log 900 smooth", "box nearest smooth"]);
    const empty = scroller(log, { messages: false });
    empty.follow();
    log.calls.length = 0;
    empty.syncLayout();
    assert.deepEqual(log.calls, []);
  });
});

describe("createLogScroller: a reply arriving", () => {
  it("moves only the log, never the page", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow();
    log.calls.length = 0;
    log.scrollHeight = 950;
    s.follow();
    assert.deepEqual(log.calls, ["log 950 smooth"]);
  });

  it("does not follow a reader who has scrolled up", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow();
    log.calls.length = 0;
    log.scrollTop = 100;
    s.noteScroll();
    log.scrollHeight = 950;
    s.follow();
    assert.deepEqual(log.calls, []);
  });

  it("stops following after even a small nudge up", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow(); // at the end: 600
    log.scrollTop = 580; // 20px up, inside the 48px slack
    s.noteScroll();
    log.calls.length = 0;
    log.scrollHeight = 950;
    s.follow();
    assert.deepEqual(log.calls, []);
  });

  it("keeps following when the log only moved up because its content got shorter", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow(); // at the end: 600
    log.scrollHeight = 850; // content shrank; the browser clamps the position to the new end
    log.scrollTop = 550;
    s.noteScroll();
    log.calls.length = 0;
    log.scrollHeight = 950;
    s.follow();
    assert.deepEqual(log.calls, ["log 950 smooth"]);
  });

  it("follows again once the reader is back near the end", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow();
    log.scrollTop = 100;
    s.noteScroll();
    log.scrollTop = 580;
    s.noteScroll();
    log.calls.length = 0;
    log.scrollHeight = 950;
    s.follow();
    assert.deepEqual(log.calls, ["log 950 smooth"]);
  });

  it("keeps following through its own smooth scroll, which only ever moves down", () => {
    const log = fakeLog({ scrollHeight: 2000 });
    const s = scroller(log);
    s.follow(); // opens at 1700, the end
    log.scrollHeight = 2400;
    s.follow(); // a chunk: a smooth scroll starts, the log has not moved yet
    log.scrollTop = 1900; // the animation, halfway down and not yet near the end
    s.noteScroll();
    log.calls.length = 0;
    log.scrollHeight = 2500;
    s.follow(); // the next chunk still follows
    assert.deepEqual(log.calls, ["log 2500 smooth"]);
  });
});

describe("createLogScroller: the reader's own send", () => {
  it("goes to the end and brings the box on screen, even after the reader scrolled up", () => {
    const log = fakeLog();
    const s = scroller(log);
    s.follow();
    log.scrollTop = 100;
    s.noteScroll();
    log.calls.length = 0;
    s.sendNext();
    s.follow();
    assert.deepEqual(log.calls, ["log 900 smooth", "box nearest smooth"]);
  });

  it("never animates when the reader asks for reduced motion", () => {
    const log = fakeLog();
    const s = scroller(log, { reduced: true });
    s.follow();
    s.sendNext();
    s.follow();
    s.follow();
    assert.ok(log.calls.every((call) => !call.includes("smooth")), log.calls.join(", "));
  });

  it("does nothing before the log is on the page", () => {
    const s = createLogScroller({ getLog: () => null, hasMessages: () => true, reducedMotion: () => false });
    assert.doesNotThrow(() => s.follow());
  });
});

describe("scrollWithFallback", () => {
  it("uses \"auto\" where the browser does not know \"instant\"", () => {
    const seen: string[] = [];
    scrollWithFallback((behavior) => {
      seen.push(behavior);
      if (behavior === "instant") throw new TypeError("The provided value 'instant' is not a valid enum value");
    }, "instant");
    assert.deepEqual(seen, ["instant", "auto"]);
  });

  it("passes any other failure on", () => {
    assert.throws(
      () => scrollWithFallback(() => {
        throw new RangeError("other");
      }, "smooth"),
      RangeError,
    );
  });
});
