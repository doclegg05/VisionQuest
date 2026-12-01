// A suite-level skip next to enough real tests to meet the minimum, so only
// the skip rule can fail the run. Node counts the skipped suite as 0 tests and
// 0 skipped, so the summary alone cannot see it.
import { describe, it } from "node:test";

it("real one", () => {});
it("real two", () => {});

describe("real SQL", { skip: true }, () => {
  it("reads", () => {});
});
