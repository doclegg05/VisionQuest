// Calls it() from outside the test file, the way ESLint's RuleTester does for
// src/lib/spokes-lint-rule.test.ts. Node then stamps each result with this
// file, not the test file that imported it.
import { it } from "node:test";

export function registerTests(count) {
  for (let i = 1; i <= count; i += 1) it(`registered ${i}`, () => {});
}
