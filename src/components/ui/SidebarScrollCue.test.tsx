import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";

import { SidebarScrollCue, isMoreBelow } from "./SidebarScrollCue";

describe("isMoreBelow", () => {
  it("is true only while the last link's bottom edge is below the visible bottom", () => {
    assert.equal(isMoreBelow(620, 600), true);
    assert.equal(isMoreBelow(600, 600), false, "a last row that ends at the edge is fully visible");
    assert.equal(isMoreBelow(560, 600), false, "padding below the last row is not hidden content");
  });
});

describe("SidebarScrollCue", () => {
  it("renders nothing when nothing is below", () => {
    assert.equal(renderToString(<SidebarScrollCue show={false} />), "");
  });

  it("is hidden from assistive tech, takes no taps, and carries a down caret", () => {
    const html = renderToString(<SidebarScrollCue show />);
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /pointer-events-none/);
    assert.match(html, /<svg/);
  });
});
