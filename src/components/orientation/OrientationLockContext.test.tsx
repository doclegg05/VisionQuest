import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { SegmentError } from "@/components/ui/SegmentError";
import StudentError from "@/app/(student)/error";
import OrientationError from "@/app/(student)/orientation/error";
import HelpError from "@/app/(student)/help/error";
import { OrientationLockProvider } from "./OrientationLockContext";

// FS10: a locked student cannot open the dashboard. If Orientation itself
// fails, a dashboard link would bounce them straight back to the failing page.
const props = { error: new Error("x"), reset: () => undefined };

function render(node: React.ReactNode, locked: boolean): string {
  return renderToString(<OrientationLockProvider locked={locked}>{node}</OrientationLockProvider>).replaceAll("<!-- -->", "");
}

describe("the student error pages while orientation is locked", () => {
  for (const [name, node] of [
    ["the shared segment error", <SegmentError key="s" {...props} title="We couldn't load this" message="Go back to your dashboard." />],
    ["Orientation's error", <OrientationError key="o" {...props} />],
    ["the group's error", <StudentError key="g" {...props} />],
  ] as const) {
    it(`${name}: says try again or go to Help, and links only to Help`, () => {
      const html = render(node, true);
      assert.match(html, /Try again, or go to Help\. If you need help right now, call or text 988\./);
      assert.doesNotMatch(html, /href="\/dashboard"/);
      assert.match(html, /href="\/help"[^>]*>Go to Help</);
      assert.doesNotMatch(html, /dashboard/i);
    });

    it(`${name}: keeps the dashboard for an approved student`, () => {
      assert.match(render(node, false), /href="\/dashboard"/);
    });
  }
});

describe("Help's own error page", () => {
  for (const locked of [true, false]) {
    it(`offers the crisis line and Try again, and never Help or home (locked: ${locked})`, () => {
      const html = render(<HelpError {...props} />, locked);
      assert.match(html, /If you need help right now, call or text 988\./);
      assert.match(html, /href="tel:988"[^>]*class="[^"]*min-h-11/);
      assert.match(html, /href="sms:988"/);
      assert.match(html, />Try again</);
      assert.doesNotMatch(html, /href="\/help"|Go to Help|dashboard/);
    });
  }
});
