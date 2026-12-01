import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { TOUR_AGAIN_HREF } from "@/app/(student)/welcome/tour-again";
import { HelpView, type HelpViewProps } from "@/components/help/HelpView";
import { CRISIS_RESOURCE_BLOCK, CRISIS_RESOURCE_BLOCK_ES } from "@/lib/chat/crisis-resource-blocks";

const OPEN: HelpViewProps = { locked: false, instructorNames: ["Ana Ruiz"] };
const LOCKED: HelpViewProps = { locked: true, instructorNames: ["Ana Ruiz"] };

function render(props: HelpViewProps): string {
  return renderToString(<HelpView {...props} />);
}

function headings(html: string): string[] {
  return [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => (m[1] ?? "").replace(/&#x27;/g, "'"));
}

function decoded(html: string): string {
  return html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
}

describe("Help page", () => {
  it("offers the welcome tour again", () => {
    const html = render(OPEN);
    const link = html.match(/<a[^>]*href="([^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*Take the tour again(?:(?!<\/a>)[\s\S])*)<\/a>/);

    assert.ok(link, "Help has a 'Take the tour again' link");
    assert.equal(link[1].replace(/&amp;/g, "&"), TOUR_AGAIN_HREF);
    assert.match(link[0], /min-h-11/, "the link is a 44px touch target");
  });

  it("puts the tour card right after what to do when something will not load", () => {
    const list = headings(render(OPEN));
    assert.equal(list[list.indexOf("Something won't load") + 1], "Not sure where things are?");
  });

  it("reads the link as plain words, with the arrow hidden from screen readers", () => {
    const html = render(OPEN);
    const link = html.match(/<a[^>]*href="\/welcome\?tour=again"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "";
    assert.doesNotMatch(link, /→/);
    assert.match(link, /<svg[^>]*aria-hidden="true"/);
    assert.equal(link.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim(), "Take the tour again");
  });

  it("points that link at the welcome tour", () => {
    assert.match(TOUR_AGAIN_HREF, /^\/welcome\?/);
  });
});

describe("Help page: FS10", () => {
  for (const [who, props] of [["a locked student", LOCKED], ["an approved student", OPEN]] as const) {
    it(`puts the crisis lines first, in English and Spanish, for ${who}`, () => {
      const html = render(props);
      assert.equal(headings(html)[0], "Need help right now?");
      const text = decoded(html);
      assert.ok(text.includes(CRISIS_RESOURCE_BLOCK.trim()), "English 988 line");
      assert.ok(text.includes(CRISIS_RESOURCE_BLOCK_ES.trim()), "Spanish 988 line");
      assert.match(html, /<p lang="es"/);
      assert.match(html, /href="tel:988"[^>]*class="[^"]*min-h-11/);
      assert.match(html, /href="sms:988"/);
      assert.match(html, />Llamar al 988</);
      assert.match(html, /href="sms:988\?body=AYUDA"[^>]*>[\s\S]*?Enviar AYUDA al 988/);
    });
  }

  it("hides the Advising and Sage links while locked", () => {
    const html = render(LOCKED);
    assert.doesNotMatch(html, /href="\/appointments"/);
    assert.doesNotMatch(html, /href="\/chat/);
    assert.ok(!headings(html).includes("What Sage Can Help With"));
  });

  it("keeps them for an approved student", () => {
    const html = render(OPEN);
    assert.match(html, /href="\/appointments"/);
    assert.ok(headings(html).includes("What Sage Can Help With"));
  });

  it("names one instructor, several, or sends the student to program staff, with no contact details", () => {
    assert.ok(decoded(render({ locked: true, instructorNames: ["Ana Ruiz"] })).includes("Your instructor is Ana Ruiz."));
    assert.ok(
      decoded(render({ locked: true, instructorNames: ["Ana Ruiz", "Ben Cole", "Cy Day"] })).includes(
        "Your instructors are Ana Ruiz, Ben Cole and Cy Day.",
      ),
    );
    const none = decoded(render({ locked: true, instructorNames: [] }));
    assert.ok(none.includes("Ask your program staff for help."));
    assert.doesNotMatch(render(LOCKED), /mailto:|@/);
  });
});

describe("Help page: order and words (FS10 review)", () => {
  it("puts the instructor second, right after the crisis lines, with the section other screens link to", () => {
    const html = render(LOCKED);
    assert.deepEqual(headings(html).slice(0, 2), ["Need help right now?", "Talk to your instructor"]);
    assert.match(html, /<section id="who-to-ask"/);
  });

  it("says instructor, never teacher", () => {
    for (const props of [OPEN, LOCKED]) assert.doesNotMatch(decoded(render(props)), /\bteacher/i);
  });
});
