import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, '..', '..', '..');
const script = path.join(here, '..', 'owner-steps.sh');
// Helpers the script sources; split out to keep each file under 800 lines.
const helpers = path.join(here, '..', 'owner-steps-lib.sh');

const STEP_HEADERS = ['OW1:', 'OW2:', 'OW3:', 'O-1:', 'O-3:', 'O-6:'];
const SECRET_COMMAND = 'gh secret set CRON_CHECK_DATABASE_URL --repo doclegg05/VisionQuest';

function tempRoot(prefix) {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

// Every file and folder under dir, as relative paths.
function listTree(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      out.push(path.relative(dir, full));
      if (entry.isDirectory()) walk(full);
    }
  };
  walk(dir);
  return out.sort();
}

// A shell tool that, if it is ever run, leaves a marker file behind.
function writeTrapTool(binDir, name, markerDir) {
  const file = path.join(binDir, name);
  writeFileSync(file, `#!/bin/sh\necho called > "${markerDir}/${name}-was-run"\nexit 99\n`);
  chmodSync(file, 0o755);
}

// A copy of the repository layout the script needs, so its default output
// folder lands inside the temporary root and nothing touches this checkout.
function makeCopy() {
  const root = tempRoot('owner-steps-copy-');
  mkdirSync(path.join(root, 'scripts', 'terminal'), { recursive: true });
  const copy = path.join(root, 'scripts', 'terminal', 'owner-steps.sh');
  copyFileSync(script, copy);
  copyFileSync(helpers, path.join(root, 'scripts', 'terminal', 'owner-steps-lib.sh'));
  copyFileSync(path.join(repoRoot, 'render.yaml'), path.join(root, 'render.yaml'));
  const bin = path.join(root, 'trap-bin');
  mkdirSync(bin);
  for (const tool of ['gh', 'curl', 'node', 'open', 'xdg-open']) writeTrapTool(bin, tool, root);
  return { root, copy, bin };
}

test('the script and its helpers parse with bash -n', () => {
  for (const file of [script, helpers]) {
    const r = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${file}: ${r.stderr}`);
  }
});

test('a dry run prints all six steps and every command, runs nothing and writes nothing', () => {
  const { root, copy, bin } = makeCopy();
  try {
    const before = listTree(root);
    const r = spawnSync('bash', [copy, '--dry-run'], {
      cwd: root,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: 20_000,
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    let last = -1;
    for (const header of STEP_HEADERS) {
      const at = r.stdout.indexOf(header);
      assert.ok(at > last, `step ${header} missing or out of order`);
      last = at;
    }
    for (const command of [
      'node scripts/readiness/uptime.mjs',
      'gh workflow run "Benchmarks" --repo doclegg05/VisionQuest',
      SECRET_COMMAND,
      'gh workflow run "Cron Health" --repo doclegg05/VisionQuest',
      'gh run list --workflow "Cron Health" --repo doclegg05/VisionQuest',
    ]) {
      assert.ok(r.stdout.includes(command), `dry run does not show: ${command}`);
    }
    assert.match(r.stdout, /reports\/terminal\/owner-steps\/evidence\.md/);
    assert.deepEqual(listTree(root), before, 'the dry run created or removed a file');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('it stops with a clear message when a tool it needs is missing', () => {
  const root = tempRoot('owner-steps-tools-');
  try {
    const bin = path.join(root, 'bin');
    mkdirSync(bin);
    writeTrapTool(bin, 'curl', root);
    writeTrapTool(bin, 'node', root);
    const bash = spawnSync('sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
    const r = spawnSync(bash, [script, '--dry-run'], {
      env: { PATH: bin },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /\bgh\b/);
    assert.doesNotMatch(r.stderr + r.stdout, /sudo/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Static half of the secret proof. The one line that runs `gh secret set` must
// be a plain foreground command: no $(...) or backticks that would capture
// its output, no pipe or redirect that would feed or read it, no `&`, and no
// --body or --env-file flag that would put the value on the command line.
// The wizard library above the STAGES marker is the same in every wizard and
// has a set_secret helper that pipes a value into gh. The second test proves
// the authored part never calls it, or any other helper that takes a value
// or reads .env.
function authoredLines() {
  const text = readFileSync(script, 'utf8');
  const marker = text.indexOf('\n# STAGES:');
  assert.ok(marker > 0, 'STAGES marker missing');
  return [...text.slice(marker).split('\n'), ...readFileSync(helpers, 'utf8').split('\n')];
}

test('no value-taking or .env-reading library helper is ever called', () => {
  for (const line of authoredLines()) {
    if (/^\s*#/.test(line)) continue;
    assert.doesNotMatch(
      line,
      // In command position: start of line, after ; && || ( or a keyword.
      /(^\s*|[;&|(]\s*|\b(if|then|else|do|while)\s+|!\s*|\$\(\s*)(ask|ask_secret|write_env|set_secret|set_var|_existing|finish|banner)(\s|;|$)/,
      `library helper called: ${line}`,
    );
    assert.doesNotMatch(line, /\.env\b/, `mentions .env: ${line}`);
  }
});

test('the secret command is a bare foreground call that nothing captures', () => {
  const lines = authoredLines();
  const exec = lines.filter((line) => /^\s*(if\s+!?\s*)?gh\s+secret\s+set\b/.test(line));
  assert.equal(exec.length, 1, 'expected exactly one line that runs gh secret set');
  assert.match(
    exec[0],
    /^\s*(if\s+)?gh secret set CRON_CHECK_DATABASE_URL --repo doclegg05\/VisionQuest(;\s*then)?\s*$/,
  );
  for (const line of lines) {
    if (!/secret\s+set/.test(line) || line === exec[0]) continue;
    // Every other mention must be text shown to Britt, never a command.
    assert.match(line, /^\s*(#|say |step |note |warn |show_cmd |printf )/, `unexpected use: ${line}`);
    assert.doesNotMatch(line, /\$\(|`/, `captured: ${line}`);
  }
  assert.doesNotMatch(lines.join('\n'), /secret set[^\n]*(--body|-b |--env-file|-f )/);
});

// Fake gh, run by the real node binary. It writes what it saw to a log
// outside the output folder: its arguments and the identity (device and
// inode) of its standard input and output. For `secret set` it reads one line,
// a byte at a time, the way the real gh reads the pasted value.
function writeFakeGh(bin, log) {
  const file = path.join(bin, 'gh');
  writeFileSync(
    file,
    `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const id = (fd) => { const s = fs.fstatSync(fd); return s.dev + ':' + s.ino; };
const entry = { args, stdin: id(0), stdout: id(1) };
if (args[0] === 'secret') {
  const buf = Buffer.alloc(1); let line = '';
  while (fs.readSync(0, buf, 0, 1, null) === 1 && buf[0] !== 10) line += String.fromCharCode(buf[0]);
  entry.readBytes = line.length;
}
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(entry) + '\\n');
if (args[0] === 'run' && args.includes('databaseId')) process.stdout.write('100\\n');
if (args[0] === 'run' && args.includes('databaseId,status,conclusion,event')) process.stdout.write('101|completed|success|workflow_dispatch\\n');
process.exit(0);
`,
  );
  chmodSync(file, 0o755);
}

// Run the script for real on one step, with stdin and stdout as plain files
// so their inodes can be compared with what the fake gh saw.
function runStep(step, answers, extraEnv = {}) {
  const root = tempRoot('owner-steps-run-');
  const bin = path.join(root, 'bin');
  mkdirSync(bin);
  const log = path.join(root, 'gh-calls.jsonl');
  writeFakeGh(bin, log);
  writeTrapTool(bin, 'open', root);
  writeTrapTool(bin, 'xdg-open', root);
  const outDir = path.join(root, 'out');
  const inFile = path.join(root, 'answers.txt');
  writeFileSync(inFile, answers.join('\n') + '\n');
  const outFile = path.join(root, 'stdout.txt');
  const inFd = openSync(inFile, 'r');
  const outFd = openSync(outFile, 'w');
  const r = spawnSync('bash', [script, '--only', step, '--out-dir', outDir], {
    cwd: repoRoot,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...extraEnv },
    stdio: [inFd, outFd, outFd],
    timeout: 20_000,
  });
  const stdinId = fstatSync(inFd);
  const stdoutId = fstatSync(outFd);
  closeSync(inFd);
  closeSync(outFd);
  const calls = existsSync(log)
    ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    : [];
  return {
    root,
    outDir,
    status: r.status,
    output: readFileSync(outFile, 'utf8'),
    calls,
    stdinId: `${stdinId.dev}:${stdinId.ino}`,
    stdoutId: `${stdoutId.dev}:${stdoutId.ino}`,
  };
}

function readOut(outDir) {
  if (!existsSync(outDir)) return '';
  return listTree(outDir)
    .filter((f) => statSync(path.join(outDir, f)).isFile())
    .map((f) => readFileSync(path.join(outDir, f), 'utf8'))
    .join('\n');
}

// Dynamic half of the secret proof. The fake gh checks that its standard input
// and output are the very files the test handed the script: had the script
// piped into gh, or captured gh's output with $(...), gh would see a pipe with
// a different identity. The pasted value must also appear nowhere the script
// wrote, neither on screen nor in the evidence or state file.
test('OW3 hands the terminal to gh secret set and never sees the value', () => {
  const SECRET = 'postgresql://postgres:VERY-SECRET-VALUE@db.example.test:5432/postgres';
  const run = runStep('OW3', [
    '', // start the step
    'y', // ready, run the command
    SECRET, // typed at gh's own prompt, read by the fake gh
    'y', // start the Cron Health run
    '', // check the run
  ]);
  try {
    assert.equal(run.status, 0, run.output);
    const secretCall = run.calls.find((c) => c.args[0] === 'secret');
    assert.ok(secretCall, 'gh secret set was not run');
    assert.deepEqual(secretCall.args, SECRET_COMMAND.split(' ').slice(1));
    assert.equal(secretCall.stdin, run.stdinId, 'gh did not get the terminal as its input');
    assert.equal(secretCall.stdout, run.stdoutId, "gh's output was captured, not shown");
    assert.equal(secretCall.readBytes, SECRET.length);
    assert.ok(!run.output.includes('VERY-SECRET-VALUE'), 'the value reached the screen');
    const written = readOut(run.outDir);
    assert.ok(!written.includes('VERY-SECRET-VALUE'), 'the value reached a file');
    assert.match(written, /\| Cron jobs registered and healthy \| \d{4}-\d{2}-\d{2} \| verified \|/);
    const dispatch = run.calls.find((c) => c.args[0] === 'workflow');
    assert.deepEqual(dispatch.args, ['workflow', 'run', 'Cron Health', '--repo', 'doclegg05/VisionQuest']);
  } finally {
    rmSync(run.root, { recursive: true, force: true });
  }
});

test('a typed answer that looks like a connection string is refused and never written', () => {
  const run = runStep('O-1', [
    '', // start the step
    'postgresql://postgres:hunter2@db.example.test:6543/postgres', // refused
    'Oregon', // Render region
    'East US (North Virginia)', // Supabase region
    '2', // DATABASE_URL: no
    '2', // ADMIN_DATABASE_URL: no
    '1', // auto-deploy on commit
  ]);
  try {
    assert.equal(run.status, 0, run.output);
    assert.ok(!run.output.includes('hunter2'), 'the refused answer was echoed');
    const written = readOut(run.outDir);
    assert.ok(!written.includes('hunter2'));
    assert.match(written, /\| O-1: Render region recorded \| [\d-]+ \| verified \| Render region: Oregon \|/);
    assert.match(written, /\| O-1: Supabase region recorded \| [\d-]+ \| verified \| Supabase region: East US \(North Virginia\) \|/);
    assert.match(written, /\| O-1: Connection string mode recorded \| [\d-]+ \| verified \|/);
    assert.match(written, /\| O-1: Whether a merge to main deploys on its own \| [\d-]+ \| verified \| Auto-Deploy: yes/);
    assert.deepEqual(run.calls, [], 'O-1 should not call gh');
  } finally {
    rmSync(run.root, { recursive: true, force: true });
  }
});

test('a finished step is remembered and the next run starts at the first open step', () => {
  const first = runStep('O-1', ['', 'Oregon', 'Ohio', '1', '1', '3']);
  try {
    assert.equal(first.status, 0, first.output);
    const second = spawnSync('bash', [script, '--out-dir', first.outDir], {
      cwd: repoRoot,
      input: 'q\n',
      encoding: 'utf8',
      timeout: 20_000,
    });
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.match(second.stdout, /O-1: .*done/);
    assert.match(second.stdout, /OW1:/);
    assert.match(second.stdout, /progress is saved/i);
    assert.doesNotMatch(second.stdout, /Stage \d\/6/, 'q should stop before any step starts');
  } finally {
    rmSync(first.root, { recursive: true, force: true });
  }
});
