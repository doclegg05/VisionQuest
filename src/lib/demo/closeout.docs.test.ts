/**
 * The demo closeout's written procedure and the ignore rules beside it
 * (readiness H10).
 *
 * The repository is public and the closeout handles the production connection
 * string and a full export of student records. These tests pin the two places
 * a mistake would publish them: the commands DEPLOY.md tells the owner to type,
 * and what `git add -A` would pick up from the checkout.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string): string => readFileSync(path.join(ROOT, file), "utf8");

/** The text of a `##` or `###` section of DEPLOY.md, heading included, up to the next heading of that depth or shallower. */
function section(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.replace(/^#+\s*/, "") === heading && line.startsWith("#"));
  assert.notEqual(start, -1, `DEPLOY.md has no heading "${heading}"`);
  const depth = lines[start].match(/^#+/)?.[0].length ?? 0;
  const length = lines.slice(start + 1).findIndex((line) => {
    const hashes = line.match(/^(#+)\s/)?.[1].length ?? 0;
    return hashes > 0 && hashes <= depth;
  });
  return lines.slice(start, length === -1 ? undefined : start + 1 + length).join("\n");
}

/** True when git would leave this path out of `git add -A`. */
function ignored(file: string): boolean {
  const result = spawnSync("git", ["check-ignore", "--quiet", "--no-index", file], { cwd: ROOT });
  assert.ok(result.status === 0 || result.status === 1, `git check-ignore could not run for ${file}`);
  return result.status === 0;
}

describe("demo closeout ignore rules", () => {
  it("keeps a database export at the top of the checkout out of git", () => {
    for (const file of ["backup.sql", "visionquest.dump", "backups/2026-12-19.sql", "backups/anything.txt"]) {
      assert.equal(ignored(file), true, file);
    }
  });

  it("still tracks every Prisma migration and any other SQL below the top level", () => {
    for (const file of ["prisma/migrations/x/migration.sql", "prisma/migrations/20260101000000_x/migration.sql", "scripts/sql/report.sql", "docs/backups/note.md"]) {
      assert.equal(ignored(file), false, file);
    }
  });

  it("anchors the three rules at the root, with no rule that could match a migration", () => {
    const rules = read(".gitignore").split("\n").map((line) => line.trim());

    for (const rule of ["/*.sql", "/*.dump", "/backups/"]) assert.ok(rules.includes(rule), rule);
    assert.deepEqual(rules.filter((rule) => /^\*+\.sql$|^\*\*\/\*\.sql$/.test(rule)), []);
  });
});

describe("demo closeout backup commands in DEPLOY.md", () => {
  const backups = section(read("DEPLOY.md"), "Backups");

  it("never shows a connection string, or a name standing in for one, on a command line", () => {
    assert.doesNotMatch(backups, /"DIRECT_URL"|"DATABASE_URL"|"ADMIN_DATABASE_URL"/);
    assert.doesNotMatch(backups, /postgres(ql)?:\/\//);
    for (const command of backups.split("\n").filter((line) => /^\s*(pg_dump|psql|pg_restore)\b/.test(line))) {
      assert.match(command, /"\$ADMIN_DATABASE_URL"/, command);
    }
    assert.match(backups, /read -rs ADMIN_DATABASE_URL/);
  });

  it("writes the export outside the checkout, in a folder and a file only the owner can read", () => {
    assert.match(backups, /mkdir -p -m 700 "\$HOME\/VisionQuest-backups"/);
    assert.match(backups, /pg_dump .*--file="\$HOME\/VisionQuest-backups\//);
    assert.match(backups, /chmod 600 "\$HOME\/VisionQuest-backups\//);
    assert.doesNotMatch(backups, /> *backup\.sql|< *backup\.sql/);
  });

  it("says which connection pg_dump needs", () => {
    assert.match(backups, /6543/);
    assert.match(backups, /transaction pooler/i);
    assert.match(backups, /session|direct/i);
  });
});

describe("demo closeout procedure in DEPLOY.md", () => {
  const deploy = read("DEPLOY.md");
  const closeout = section(deploy, "Turn it off after Dec 18, 2026");
  /** The numbered steps, each from its number to the next one. */
  const steps = closeout.split(/\n(?=\d+\. \*\*)/).slice(1);
  const stepWith = (text: string): number => steps.findIndex((step) => step.includes(text));

  it("is a list of numbered steps, in order, each with what success looks like and what to do if not", () => {
    assert.ok(steps.length >= 10, `only ${steps.length} steps`);
    assert.deepEqual(steps.map((step) => Number(step.match(/^(\d+)\./)?.[1])), steps.map((_, index) => index + 1));
    for (const [index, step] of steps.entries()) {
      assert.match(step, /\*\*Success:\*\*/, `step ${index + 1} does not say what success looks like`);
      assert.match(step, /\*\*If not:\*\*/, `step ${index + 1} does not say what to do if it fails`);
    }
    assert.match(closeout, /stop, keep the output,? and ask a developer|stop, keep the output, ask a developer/i);
  });

  it("uses no dash characters", () => {
    assert.doesNotMatch(closeout, /[‒-―]/);
    assert.doesNotMatch(closeout, / - /);
  });

  it("starts from the main checkout, brought up to date, in a terminal used only for this", () => {
    const first = steps[0];

    for (const command of ["git switch main", "git pull", "npm ci", "npx prisma generate"]) assert.ok(first.includes(command), command);
    assert.match(first, /new terminal window/);
    assert.match(first, /main checkout/);
  });

  it("turns demo mode off, keeps AI_LOCAL_ONLY in that same step, and waits 15 minutes after the deploy is live", () => {
    const off = steps[stepWith("delete the key `COHORT_DEMO_MODE`")];

    assert.ok(off, "no step deletes COHORT_DEMO_MODE");
    assert.match(off, /`AI_LOCAL_ONLY`[^.]*`true`/);
    assert.match(off, /Live/);
    assert.ok(stepWith("15 minutes") > stepWith("delete the key `COHORT_DEMO_MODE`") - 1);
    assert.match(closeout, /15 minutes/);
    assert.ok(stepWith("15 minutes") < stepWith("scripts/demo-closeout.ts"), "the wait must come before the tool is run");
  });

  it("reads the connection string into a variable, clears the clipboard, and names where the value lives", () => {
    const paste = steps[stepWith("read -rs ADMIN_DATABASE_URL")];

    assert.ok(paste, "no step reads the connection string");
    assert.match(paste, /pbcopy < \/dev\/null/);
    assert.match(paste, /Render dashboard, service `visionquest`, \*\*Environment\*\* tab/);
    assert.match(paste, /key `ADMIN_DATABASE_URL`/);
    assert.doesNotMatch(closeout, /postgres(ql)?:\/\//);
    assert.doesNotMatch(closeout, /ADMIN_DATABASE_URL=/);
  });

  it("confirms the backup right before the apply and says what a restore loses", () => {
    const apply = stepWith("--apply --confirm-demo-disabled --expect-accounts=");
    const backup = steps[apply - 1];

    assert.ok(apply > 0, "no step runs the apply");
    assert.match(backup, /backup/i);
    assert.match(backup, /every change made after/i);
  });

  it("previews before the apply, passes the previewed count, and previews again after", () => {
    const previews = steps.map((step, index) => (/scripts\/demo-closeout\.ts\n/.test(step) ? index : -1)).filter((index) => index >= 0);
    const apply = stepWith("--apply --confirm-demo-disabled --expect-accounts=");

    assert.ok(previews.some((index) => index < apply), "no preview before the apply");
    assert.ok(previews.some((index) => index > apply), "no preview after the apply");
  });

  it("makes the test for success both that marked is 0 and that unmarked students is the expected number", () => {
    assert.doesNotMatch(closeout, /`unmarked` is the people it leaves alone/);
    assert.match(closeout, /`marked` is 0[^.]*AND `unmarked\.students` is the number you expect/);
    assert.match(closeout, /above 0 means mock accounts may still be in the database/);
    assert.match(closeout, /`rowsPointingAtNothing\.total` is 0/);
  });

  it("sets REAL_STUDENT_DATA only after the apply and the second preview", () => {
    const declare = stepWith("add the key `REAL_STUDENT_DATA`");

    assert.ok(declare > stepWith("--apply --confirm-demo-disabled --expect-accounts="), "REAL_STUDENT_DATA must come after the apply");
    assert.match(steps[stepWith("delete the key `COHORT_DEMO_MODE`")], /Do not add `REAL_STUDENT_DATA` yet/);
  });

  it("closes the terminal, and comes back the next day for one more preview", () => {
    assert.match(closeout, /Close the terminal window/);
    const nextDay = steps[stepWith("next day")];

    assert.ok(nextDay, "no step for the next day");
    assert.match(nextDay, /`marked` is still 0/);
    assert.ok(stepWith("next day") > stepWith("Close the terminal window"));
  });

  it("says the stored files may be real visitors' documents, that the tool leaves them, and that removing them is not built", () => {
    assert.match(closeout, /may hold real visitors' documents/);
    assert.match(closeout, /The tool does not remove them/);
    assert.match(closeout, /a separate step that is not built yet/);
  });

  it("does not promise that a failure deleted nothing", () => {
    assert.doesNotMatch(closeout, /rolled back, and nothing was deleted|the transaction was rolled back/i);
    assert.match(closeout, /does not know whether the closeout was saved/);
    assert.match(closeout, /Do not change the database by hand/);
  });

  it("lists REAL_STUDENT_DATA in the environment table", () => {
    assert.match(section(deploy, "Optional"), /\| `REAL_STUDENT_DATA` \|/);
  });
});
