import { afterEach, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToString } from "react-dom/server";

import type { MessageBoxHandle } from "./ChatInput";

// FS5: a starter chip such as "Help me set a new goal for " is the start of a
// sentence. Tapping it puts the text in the message box for the student to
// finish; it never sends the half sentence to Sage.
//
// No DOM library is installed, so nothing can be clicked here. The chips and
// the message box are replaced with stand-ins that capture what ChatWindow
// hands them: the test calls the chip's onSelect the way a tap would, and the
// stand-in box records what ChatWindow asks it to do. fill-message-box.test.ts
// covers what the real box does with that request.

mock.module("next/navigation", {
  namedExports: { useSearchParams: () => new URLSearchParams() },
});

const apiFetchUrls: string[] = [];
mock.module("@/lib/api", {
  namedExports: {
    apiFetch: async (url: string) => {
      apiFetchUrls.push(url);
      return new Response(null, { status: 500 });
    },
  },
});

mock.module("next/link", {
  defaultExport: ({ href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    React.createElement("a", { href, ...rest }),
});

let chipSelect: ((prefill: string) => void) | undefined;
mock.module("./StarterChips", {
  namedExports: {
    StarterChips: ({ onSelect }: { onSelect: (prefill: string) => void }) => {
      chipSelect = onSelect;
      return null;
    },
  },
});

const filled: string[] = [];
const fakeBox: MessageBoxHandle = {
  focus: () => undefined,
  fill: (text: string) => {
    filled.push(text);
  },
};
mock.module("./ChatInput", {
  defaultExport: ({ messageBoxRef }: { messageBoxRef?: React.MutableRefObject<MessageBoxHandle | null> }) => {
    // renderToString attaches no refs, so the stand-in hands itself over.
    if (messageBoxRef) messageBoxRef.current = fakeBox;
    return null;
  },
});

let ChatWindow: typeof import("./ChatWindow").default;

before(async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  ChatWindow = (await import("./ChatWindow")).default;
});

afterEach(() => {
  apiFetchUrls.length = 0;
  filled.length = 0;
  chipSelect = undefined;
});

describe("starter chips fill the message box (FS5)", () => {
  for (const role of ["student", "teacher"] as const) {
    it(`a ${role} chip puts its text in the box and sends nothing`, async () => {
      renderToString(<ChatWindow role={role} />);
      assert.ok(chipSelect, "the empty chat shows the starter chips");

      chipSelect("Help me set a new goal for ");
      // A send starts its request on the first tick; give it a few.
      for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));

      assert.ok(
        !apiFetchUrls.includes("/api/chat/send"),
        `a chip must not send; apiFetch calls: ${apiFetchUrls.join(", ")}`,
      );
      assert.deepEqual(filled, ["Help me set a new goal for "]);
    });
  }
});
