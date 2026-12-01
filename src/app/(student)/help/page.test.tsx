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

  it("points that link at the welcome tour", () => {
    assert.match(TOUR_AGAIN_HREF, /^\/welcome\?/);
  });
});
