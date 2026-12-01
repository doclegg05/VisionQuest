// Node test reporter that writes the sorted JSON list of test files that
// produced at least one result (a pass, skip or failure), as paths relative to
// the working directory. Paired with check-test-files-reported.mjs, it proves a
// full run did not drop a file silently. Use it beside the normal reporter:
//
//   NODE_OPTIONS="--test-reporter=spec --test-reporter-destination=stdout \
//     --test-reporter=./scripts/ci/reported-files-reporter.mjs \
//     --test-reporter-destination=<file>.json" npm test
import path from "node:path";

export default async function* reportedFiles(source) {
  const files = new Set();
  for await (const event of source) {
    // entryFile is the test file the runner started. file is where it() was
    // called, which is a helper's path when a helper registers the tests
    // (ESLint's RuleTester in src/lib/spokes-lint-rule.test.ts). A file that
    // fails to load reports with file set and no entryFile.
    const file = event.data?.entryFile ?? event.data?.file;
    if ((event.type === "test:pass" || event.type === "test:fail") && file) {
      files.add(path.isAbsolute(file) ? path.relative(process.cwd(), file) : file);
    }
  }
  yield `${JSON.stringify([...files].sort(), null, 2)}\n`;
}
