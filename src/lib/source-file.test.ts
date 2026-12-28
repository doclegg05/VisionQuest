import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readSourceText, sourcePath } from "./source-file.test-support";

it("compares Windows and POSIX paths with the same route key", () => {
  const route = "src/app/api/chat/send/route.ts";
  assert.equal(sourcePath("src\\app\\api\\chat\\send\\route.ts"), route);
  assert.equal(sourcePath(route), route);
});

it("normalizes CRLF in source checks while preserving indentation, blank lines and other characters", () => {
  const dir = mkdtempSync(join(tmpdir(), "vq-source-"));
  const file = join(dir, "sample.yml");
  try {
    writeFileSync(file, "steps:\r\n  - run: test  \r\n\r\n# café\n");
    assert.equal(readSourceText(file), "steps:\n  - run: test  \n\n# café\n");
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
});
