import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { TOUR_AGAIN_HREF } from "@/app/(student)/welcome/tour-again";
import HelpPage from "./page";

describe("Help page", () => {
  it("offers the welcome tour again", () => {
    const html = renderToString(<HelpPage />);
    const link = html.match(/<a[^>]*href="([^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*Take the tour again(?:(?!<\/a>)[\s\S])*)<\/a>/);

    assert.ok(link, "Help has a 'Take the tour again' link");
    assert.equal(link[1].replace(/&amp;/g, "&"), TOUR_AGAIN_HREF);
    assert.match(link[0], /min-h-11/, "the link is a 44px touch target");
  });

  it("puts the tour card second, after what to do when something will not load", () => {
    const headings = [...renderToString(<HelpPage />).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) =>
      (m[1] ?? "").replace(/&#x27;/g, "'"),
    );
    assert.equal(headings[1], "Not sure where things are?");
  });

  it("reads the link as plain words, with the arrow hidden from screen readers", () => {
    const html = renderToString(<HelpPage />);
    const link = html.match(/<a[^>]*href="\/welcome\?tour=again"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "";
    assert.doesNotMatch(link, /→/);
    assert.match(link, /<svg[^>]*aria-hidden="true"/);
    assert.equal(link.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim(), "Take the tour again");
  });

  it("points that link at the welcome tour", () => {
    assert.match(TOUR_AGAIN_HREF, /^\/welcome\?/);
  });
});
