// What the nightly run says about itself: the regression issue, and the last
// line of a red run. Issue #339 called an unpaid AI account a regression.
import test from "node:test";
import assert from "node:assert/strict";

import { nightlyReport } from "../lib/nightly-report.mjs";

const RUN = { runUrl: "https://example.test/runs/1", commit: "abc1234", now: new Date("2026-12-23T06:10:00.000Z") };

const outOfCredit = { suite: "sage-grounding", tier: "nightly", status: "error", notRun: "credits", error: "Out of credit.\nstack", metrics: [] };
const refused = { suite: "sage-readability", tier: "nightly", status: "error", notRun: "unavailable", error: "Refused.\nstack", metrics: [] };
const crashed = { suite: "nudge-sweep", tier: "nightly", status: "error", error: "scorer exploded\nstack", metrics: [] };
const breached = {
  suite: "rls-coverage",
  tier: "nightly",
  status: "fail",
  metrics: [
    { id: "covered", value: 0.5, floor: 0.9, baseline: 1, status: "fail" },
    { id: "fine", value: 1, floor: 0.9, status: "pass" },
  ],
};
const passed = { suite: "db-latency", tier: "nightly", status: "pass", metrics: [{ id: "p95", value: 3, floor: 9, status: "pass" }] };
const watched = { ...breached, suite: "sage-career", tier: "watch" };

const report = (results, exitCodes) => nightlyReport({ results, exitCodes, ...RUN });

test("a night whose only failures did not run leaves the regression issue alone and says why", () => {
  const { issue, verdict } = report([outOfCredit, passed], ["0", "3"]);
  assert.equal(issue, null);
  assert.match(verdict, /did not run/);
  assert.match(verdict, /out of credit/);
  assert.match(verdict, /sage-grounding/);
  assert.doesNotMatch(verdict, /regress|floor/i);
});

test("each reason is named once, with the suites it stopped", () => {
  const { verdict } = report([outOfCredit, { ...outOfCredit, suite: "explain-faithfulness" }, refused], ["0", "3"]);
  assert.equal(verdict.match(/out of credit/g).length, 1);
  assert.match(verdict, /explain-faithfulness, sage-grounding|sage-grounding, explain-faithfulness/);
  assert.match(verdict, /could not be reached[^.]*sage-readability|sage-readability[^.]*could not be reached/);
  assert.doesNotMatch(verdict, /\n/, "one line: it is a workflow annotation");
});

test("a floor breach opens the issue with the numbers", () => {
  const { issue, verdict } = report([breached, passed, watched], ["1", "0"]);
  assert.equal(issue.title, "Benchmark regression");
  assert.match(issue.body, /reported a regression/);
  assert.match(issue.body, /\*\*rls-coverage\.covered\*\*: 0\.5 against floor 0\.9 \(baseline 1\)/);
  assert.doesNotMatch(issue.body, /fine|db-latency|sage-career|did not run/);
  assert.match(issue.body, /https:\/\/example\.test\/runs\/1/);
  assert.match(issue.comment, /2026-12-23T06:10:00\.000Z/);
  assert.match(verdict, /Benchmark regression issue/);
});

test("a mixed night lists the two groups apart", () => {
  const { issue, verdict } = report([breached, outOfCredit], ["1", "3"]);
  for (const text of [issue.body, issue.comment]) {
    const [regressions, notRun] = text.split("These did not run");
    assert.match(regressions, /rls-coverage/);
    assert.doesNotMatch(regressions, /sage-grounding/);
    assert.match(notRun, /sage-grounding/);
    assert.doesNotMatch(notRun, /rls-coverage/);
  }
  assert.match(verdict, /Benchmark regression issue/);
  assert.match(verdict, /sage-grounding/);
});

test("a scorer that crashed is still a failure", () => {
  const { issue } = report([crashed], ["1", "0"]);
  assert.match(issue.body, /\*\*nudge-sweep\*\*: the benchmark broke: scorer exploded/);
  assert.doesNotMatch(issue.body, /stack/);
});

test("a step that failed without recording why is reported, even beside suites that did not run", () => {
  for (const code of ["2", ""]) {
    const { issue, verdict } = report([outOfCredit], [code, "3"]);
    assert.match(issue.body, /no failing metric recorded/);
    assert.match(verdict, /run log/);
  }
});

test("nothing secret reaches the public issue or the last line", () => {
  // Assembled here so no scanner reads the test itself as a leaked credential.
  const password = ["hunter2", "secret"].join("");
  const leak = `postgresql://app:${password}@db.example.test/x`;
  const { issue, verdict } = report(
    [{ ...crashed, error: `connect failed: ${leak}` }, { ...outOfCredit, suite: leak }],
    ["1", "3"],
  );
  assert.ok(!`${issue.body}${issue.comment}${verdict}`.includes(password));
});
