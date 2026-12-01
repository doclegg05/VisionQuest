import assert from "node:assert/strict";
import { it } from "node:test";
import { EXPECTED_SETTINGS, MIGRATION_NAME_PATTERN, OPS_CRON_JOBS, opsStatusBodySchema } from "./schema";
import * as check from "../../../scripts/ops/check-status-body.mjs";

// The "Ops status" workflow cannot load the Zod schema without installing
// dependencies, so it checks the body with a hand-written copy. This keeps
// the two in step: same lists, same pattern, same verdict on every case.

it("the hand-written check uses the schema's lists and pattern", () => {
  assert.deepEqual([...check.OPS_CRON_JOBS], [...OPS_CRON_JOBS]);
  assert.deepEqual([...check.EXPECTED_SETTINGS], [...EXPECTED_SETTINGS]);
  assert.equal(check.MIGRATION_NAME_PATTERN.source, MIGRATION_NAME_PATTERN.source);
});

type Body = typeof check.GOOD_STATUS_BODY;
type Change = (body: Body) => unknown;

/** Every key of the good body removed, nulled, wrongly typed and joined by a stranger. */
function variants(): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [["good", check.GOOD_STATUS_BODY]];
  const walk = (value: unknown, path: string[], set: (v: unknown) => unknown) => {
    out.push([`${path.join(".")}=null`, set(null)], [`${path.join(".")}=str`, set("x")], [`${path.join(".")}=-1`, set(-1)], [`${path.join(".")}=1.5`, set(1.5)]);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      out.push([`${path.join(".")}+extra`, set({ ...record, extra: 1 })]);
      for (const key of Object.keys(record)) {
        const { [key]: _drop, ...rest } = record;
        out.push([`${path.join(".")}-${key}`, set(rest)]);
        walk(record[key], [...path, key], (v) => set({ ...record, [key]: v }));
      }
    }
    if (Array.isArray(value) && value.length > 0) walk(value[0], [...path, "0"], (v) => set([v, ...value.slice(1)]));
  };
  walk(check.GOOD_STATUS_BODY, ["body"], (v) => v);
  const changes: Array<[string, Change]> = [
    ["future-proof enum", (b) => ({ ...b, data: { ...b.data, sage: { connected: "yes" } } })],
    ["bad time", (b) => ({ ...b, data: { ...b.data, checkedAt: "yesterday" } })],
    ["unknown job", (b) => ({ ...b, data: { ...b.data, scheduledJobs: { state: "ok", jobs: [{ ...b.data.scheduledJobs.jobs[0], name: "other" }] } } })],
    ["unknown result", (b) => ({ ...b, data: { ...b.data, scheduledJobs: { state: "ok", jobs: [{ ...b.data.scheduledJobs.jobs[0], lastResult: "x" }] } } })],
    ["empty missing", (b) => ({ ...b, data: { ...b.data, settings: { missing: [] } } })],
    ["no jobs", (b) => ({ ...b, data: { ...b.data, scheduledJobs: { state: "unavailable", jobs: [] } } })],
  ];
  for (const [label, change] of changes) out.push([label, change(check.GOOD_STATUS_BODY)]);
  return out;
}

it("the hand-written check and the schema give the same verdict on every variant", () => {
  const cases = variants();
  assert.ok(cases.length > 100, `only ${cases.length} cases`);
  for (const [label, body] of cases) {
    assert.equal(check.validStatusBody(body), opsStatusBodySchema.safeParse(body).success, label);
  }
});
