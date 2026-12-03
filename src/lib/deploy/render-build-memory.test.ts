import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { BUILD_HEAP_MB, withBuildHeap } from "../../../scripts/build.mjs";

// `next build` type checks the whole repo, and that check outgrew Node's
// default heap of about 2 GB on Render's 8 GB build machine: every deploy from
// 65438f46 died with "JavaScript heap out of memory" near 2,030 MB. Measured
// need on 2026-12-02 was about 2.4 GB. The fix is a heap flag on the build
// only. The running instance is much smaller, so the flag must never reach the
// start command or a service environment variable.
//
// The live service's Build Command is a Render dashboard setting that does not
// follow render.yaml, so the flag in render.yaml never reached the build. The
// `build` npm script now carries it itself (scripts/build.mjs), so `npm run
// build` gets it from any build command. render.yaml keeps its copy as a
// harmless duplicate.

const MIN_BUILD_HEAP_MB = 3072;
const MAX_BUILD_HEAP_MB = 6144;

const blueprint = readFileSync(new URL("../../../render.yaml", import.meta.url), "utf8");
const scripts = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).scripts as Record<
  string,
  string
>;
const startScript = readFileSync(new URL("../../../scripts/start-production.mjs", import.meta.url), "utf8");

function serviceCommand(yaml: string, key: "buildCommand" | "startCommand"): string | null {
  const match = yaml.match(new RegExp(`^\\s*${key}:\\s*(.+)$`, "m"));
  return match ? match[1].trim() : null;
}

function buildHeapMb(command: string): number | null {
  const match = command.match(/NODE_OPTIONS=--max-old-space-size=(\d+)\s+npm run build\b/);
  return match ? Number(match[1]) : null;
}

describe("render.yaml gives the build, and only the build, a larger Node heap", () => {
  it("sets the heap flag directly in front of npm run build, between 3 and 6 GB", () => {
    const build = serviceCommand(blueprint, "buildCommand");
    assert.ok(build, "render.yaml has no buildCommand for the web service");
    const heap = buildHeapMb(build);
    assert.ok(
      heap !== null,
      `buildCommand is "${build}". It must put NODE_OPTIONS=--max-old-space-size=<MB> right before "npm run build", ` +
        "because the type check inside next build needs more than Node's default 2 GB heap.",
    );
    assert.ok(
      heap >= MIN_BUILD_HEAP_MB,
      `the build heap is ${heap} MB. Below ${MIN_BUILD_HEAP_MB} MB leaves too little room over the ~2.4 GB the type check ` +
        "already used on 2026-12-02, and the build will run out of memory again as the code grows.",
    );
    assert.ok(
      heap <= MAX_BUILD_HEAP_MB,
      `the build heap is ${heap} MB. The build machine has 8 GB in total; above ${MAX_BUILD_HEAP_MB} MB leaves too little ` +
        "for npm, Prisma and the rest of next build, and the whole machine runs out instead of Node.",
    );
  });

  it("keeps the heap flag out of the start command", () => {
    const start = serviceCommand(blueprint, "startCommand");
    assert.ok(start, "render.yaml has no startCommand for the web service");
    assert.ok(
      !start.includes("max-old-space-size"),
      `startCommand is "${start}". The running instance is small; a large heap cap lets Node grow past the ` +
        "instance's memory instead of collecting garbage, and the service is killed.",
    );
  });

  it("declares no NODE_OPTIONS environment variable", () => {
    assert.ok(
      !/-\s*key:\s*NODE_OPTIONS\b/.test(blueprint),
      "render.yaml declares NODE_OPTIONS as an environment variable. That reaches the running service too, " +
        "where a large heap cap lets it grow past the instance's memory. Set the flag on the build command only.",
    );
  });

  it("reads the commands the way render.yaml writes them", () => {
    const sample =
      "    buildCommand: npm ci && NODE_OPTIONS=--max-old-space-size=4096 npm run build\n" +
      "    startCommand: npm start\n";
    assert.equal(buildHeapMb(serviceCommand(sample, "buildCommand") ?? ""), 4096);
    assert.equal(serviceCommand(sample, "startCommand"), "npm start");
    assert.equal(buildHeapMb("npm ci && npm run build"), null);
    assert.equal(buildHeapMb("NODE_OPTIONS=--max-old-space-size=4096 npm ci && npm run build"), null);
  });
});

describe("the build npm script carries the heap ceiling itself", () => {
  it("runs scripts/build.mjs, so any Render Build Command that calls npm run build gets the flag", () => {
    assert.equal(
      scripts.build,
      "node scripts/build.mjs",
      `package.json "build" is "${scripts.build}". It must run scripts/build.mjs, which starts next build with ` +
        "the larger heap. The Render dashboard's Build Command does not follow render.yaml, so the flag has to " +
        "live in the script that every build command calls.",
    );
  });

  it("gives next build a 4096 MB old-space ceiling", () => {
    assert.equal(BUILD_HEAP_MB, 4096);
    assert.ok(BUILD_HEAP_MB >= MIN_BUILD_HEAP_MB && BUILD_HEAP_MB <= MAX_BUILD_HEAP_MB);
    assert.equal(withBuildHeap(undefined), "--max-old-space-size=4096");
    assert.equal(withBuildHeap(""), "--max-old-space-size=4096");
  });

  it("keeps any NODE_OPTIONS already set and puts the build ceiling last, so it wins", () => {
    assert.equal(withBuildHeap("--enable-source-maps"), "--enable-source-maps --max-old-space-size=4096");
    assert.equal(
      withBuildHeap("--max-old-space-size=2048 --trace-warnings"),
      "--max-old-space-size=2048 --trace-warnings --max-old-space-size=4096",
    );
  });

  it("keeps the heap flag out of npm start", () => {
    assert.ok(
      !scripts.start.includes("max-old-space-size") && !scripts.start.includes("NODE_OPTIONS"),
      `package.json "start" is "${scripts.start}". The running instance is small; a large heap cap lets Node ` +
        "grow past the instance's memory instead of collecting garbage, and the service is killed.",
    );
    assert.ok(
      !startScript.includes("max-old-space-size") && !startScript.includes("build.mjs"),
      "scripts/start-production.mjs must not set a heap ceiling or reuse the build script's.",
    );
  });
});
