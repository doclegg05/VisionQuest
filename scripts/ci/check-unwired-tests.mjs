#!/usr/bin/env node
// Fails when a tracked test file runs in no GitHub workflow and is not on the
// committed list scripts/ci/unwired-tests.txt with a reason.
//
//   node scripts/ci/check-unwired-tests.mjs [--print-reached]
//
// A test that runs nowhere proves nothing. "Runs" means a workflow `run:` line
// names or globs the file, directly or through the npm scripts it calls, or
// through a repository script it runs whose text names the file. Database
// suites (*.db.test.*) must be named, because a glob loads them skipped.
// The list also fails when an entry is reached after all or no longer exists,
// so it cannot go stale.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  TEST_FILE,
  expandNpmScripts,
  extractRunCommands,
  filesReached,
  findUnwired,
  parseUnwiredList,
  scriptsInvoked,
} from "./unwired-tests.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const LIST = "scripts/ci/unwired-tests.txt";

const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" })
  .split("\n")
  .filter((file) => TEST_FILE.test(file) && !file.startsWith("node_modules/"));

const workflowDir = ".github/workflows";
const runs = readdirSync(path.join(root, workflowDir))
  .filter((name) => /\.ya?ml$/.test(name))
  .flatMap((name) => extractRunCommands(read(`${workflowDir}/${name}`)));

const { scripts } = JSON.parse(read("package.json"));
const commands = expandNpmScripts(runs, scripts);
// One hop into the scripts those commands run, for files a script names
// itself (a verifier that starts its own database, a gate proof).
const hops = scriptsInvoked(commands).filter((file) => existsSync(path.join(root, file)));
const reached = filesReached([...commands, ...hops.map(read)], files);

if (process.argv.includes("--print-reached")) {
  for (const file of [...reached].sort()) console.log(file);
  process.exit(0);
}

const list = parseUnwiredList(existsSync(path.join(root, LIST)) ? read(LIST) : "");
const { unwired, listedButReached, listedButMissing } = findUnwired({ files, reached, list });

for (const file of unwired) {
  console.log(`::error file=${file}::${file} runs in no workflow. Wire it into CI, delete it, or list it in ${LIST} with a reason.`);
}
for (const file of listedButReached) {
  console.log(`::error file=${LIST}::${file} is listed as unwired but a workflow runs it. Remove it from the list.`);
}
for (const file of listedButMissing) {
  console.log(`::error file=${LIST}::${file} is listed but is not a tracked test file. Remove it from the list.`);
}
const problems = unwired.length + listedButReached.length + listedButMissing.length;
if (problems > 0) process.exit(1);
console.log(`check-unwired-tests: ${files.length} test files, ${reached.size} run by a workflow, ${list.size} listed with a reason.`);
