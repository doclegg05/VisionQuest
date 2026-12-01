import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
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

function writeTool(binDir, name, body) {
  const file = path.join(binDir, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
}

// A tool that, if it is ever run, leaves a marker file behind.
function writeTrapTool(binDir, name, markerDir) {
  writeTool(binDir, name, `echo called > "${markerDir}/${name}-was-run"\nexit 99`);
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
  for (const tool of ['gh', 'curl', 'node', 'git', 'open', 'xdg-open']) writeTrapTool(bin, tool, root);
  return { root, copy, bin };
}

function dryRun(extraArgs = []) {
  const { root, copy, bin } = makeCopy();
  const before = listTree(root);
  const r = spawnSync('bash', [copy, '--dry-run', ...extraArgs], {
    cwd: root,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 20_000,
  });
  const after = listTree(root);
  rmSync(root, { recursive: true, force: true });
  return { ...r, before, after };
}

// Fakes that log every call to calls.log. git and node change behaviour
// through FAKE_* variables so each test can pick the case it needs.
function writeFakes(bin, log) {
  const logLine = `echo "$(basename "$0") $*" >> "${log}"`;
  writeTool(bin, 'gh', `${logLine}\ncase "$1" in api) echo abc1234 ;; esac\nexit 0`);
  writeTool(bin, 'curl', `${logLine}\necho '{"status":"healthy"}'\nexit 0`);
  writeTool(
    bin,
    'git',
    `${logLine}
[ "$1" = "-C" ] && shift 2
case "$1" in
  cat-file) [ -n "$FAKE_GIT_UNKNOWN" ] && exit 1; exit 0 ;;
  diff) [ -n "$FAKE_GIT_MIGRATIONS" ] && printf '%s\\n' "$FAKE_GIT_MIGRATIONS"; exit 0 ;;
esac
exit 0`,
  );
  writeTool(bin, 'node', `${logLine}\necho "VisionQuest and Sage connection checks passed."\nexit 0`);
  writeTool(bin, 'open', 'exit 0');
  writeTool(bin, 'xdg-open', 'exit 0');
}

// Run the script for real on one step, with answers on stdin and fakes on PATH.
function runStep(step, answers, extraEnv = {}, outDir) {
  const root = tempRoot('owner-steps-run-');
  const bin = path.join(root, 'bin');
  mkdirSync(bin);
  const log = path.join(root, 'calls.log');
  writeFakes(bin, log);
  const out = outDir ?? path.join(root, 'out');
  const r = spawnSync('bash', [script, '--only', step, '--out-dir', out], {
    cwd: repoRoot,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...extraEnv },
    input: answers.join('\n') + '\n',
    encoding: 'utf8',
    timeout: 20_000,
  });
  return {
    root,
    outDir: out,
    status: r.status,
    output: r.stdout + r.stderr,
    calls: existsSync(log) ? readFileSync(log, 'utf8') : '',
    evidence: readIfExists(path.join(out, 'evidence.md')),
    state: readIfExists(path.join(out, 'state.tsv')),
  };
}

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

function cleanup(run) {
  rmSync(run.root, { recursive: true, force: true });
}

// The probe names as the log line prints them, read from boot-probes.ts.
// A name built from constants (`${AI_LOCAL_ONLY_ENV}/...`) is resolved from
// the exported constants of the files it imports them from.
function bootProbeNames() {
  const probes = readFileSync(path.join(repoRoot, 'src/lib/boot-probes.ts'), 'utf8');
  const constants = {};
  for (const file of ['src/lib/boot-probes.ts', 'src/lib/ai/demo-local-only.ts']) {
    const text = readFileSync(path.join(repoRoot, file), 'utf8');
    for (const m of text.matchAll(/export const (\w+) = "([^"]+)"/g)) constants[m[1]] = m[2];
  }
  const list = probes.slice(probes.indexOf('const CONFIG_PROBES'));
  const body = list.slice(0, list.indexOf('];'));
  const names = [...body.matchAll(/name:\s*(?:"([^"]+)"|`([^`]+)`)/g)].map((m) =>
    (m[1] ?? m[2]).replace(/\$\{(\w+)\}/g, (_, k) => {
      assert.ok(k in constants, `unknown constant ${k} in a probe name`);
      return constants[k];
    }),
  );
  assert.ok(names.length >= 5, `expected the probe list, found ${names.length} names`);
  return names;
}

test('the script and its helpers parse with bash -n', () => {
  for (const file of [script, helpers]) {
    const r = spawnSync('bash', ['-n', file], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${file}: ${r.stderr}`);
  }
});

test('a dry run prints all six steps and every command, runs nothing and writes nothing', () => {
  const r = dryRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  let last = -1;
  for (const header of STEP_HEADERS) {
    const at = r.stdout.indexOf(header);
    assert.ok(at > last, `step ${header} missing or out of order`);
    last = at;
  }
  for (const command of [
    'curl -fsS --max-time 15 https://visionquest.onrender.com/api/health',
    'git fetch origin',
    'git diff --name-only abc1234..origin/main -- prisma/migrations',
    'node scripts/readiness/uptime.mjs',
  ]) {
    assert.ok(r.stdout.includes(command), `dry run does not show: ${command}`);
  }
  assert.match(r.stdout, /reports\/terminal\/owner-steps\/evidence\.md/);
  assert.deepEqual(r.after, r.before, 'the dry run created or removed a file');
});

test('the dry run makes no claim the script cannot check', () => {
  const r = dryRun();
  for (const phrase of [
    'does not change the live website',
    '5 to 10 minutes',
    'keeps running the old version',
    'November 10',
    'gh workflow run',
    'gh secret',
  ]) {
    assert.ok(!r.stdout.includes(phrase), `dry run still says: ${phrase}`);
  }
  assert.match(r.stdout, /Sage's computer/);
  assert.match(r.stdout, /backup-restore\.md, part 2\.2/);
});

test('it stops with a clear message when a tool it needs is missing', () => {
  const root = tempRoot('owner-steps-tools-');
  try {
    const bin = path.join(root, 'bin');
    mkdirSync(bin);
    for (const tool of ['curl', 'node', 'git']) writeTrapTool(bin, tool, root);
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

// The script has no way to take a secret at all: no gh secret call, no hidden
// read, and none of the template helpers that take a value or read an env file.
test('the script and its helper hold no secret-handling code', () => {
  const text = readFileSync(script, 'utf8') + '\n' + readFileSync(helpers, 'utf8');
  assert.doesNotMatch(text, /gh\s+secret/, 'a gh secret call is present');
  for (const line of text.split('\n')) {
    if (/^\s*#/.test(line)) continue;
    assert.doesNotMatch(line, /\bread\b[^\n]*\s-[a-zA-Z]*s/, `hidden read: ${line}`);
  }
  assert.doesNotMatch(text, /^\s*(ask|ask_secret|write_env|set_secret|set_var|_existing)\s*\(\)/m);
  assert.doesNotMatch(text, /ENV_FILE/);
  assert.match(text, /departs from the wizard template/);
});

test('OW1 lists every start-up check in boot-probes.ts', () => {
  const r = dryRun(['--only', 'OW1']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const name of bootProbeNames()) {
    assert.ok(r.stdout.includes(`) ${name}`), `OW1 has no choice for start-up check ${name}`);
  }
});

test('OW1 stops when Britt cannot tell what the newest deploy says', () => {
  const run = runStep('OW1', ['', '4']);
  try {
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Claude session/);
    assert.doesNotMatch(run.output, /Manual Deploy/);
    assert.doesNotMatch(run.calls, /git fetch/);
    assert.equal(run.state, '');
  } finally {
    cleanup(run);
  }
});

test('OW1 records the rollback commit and stops when a migration is waiting', () => {
  const run = runStep('OW1', ['', '2', 'ABC1234'], {
    FAKE_GIT_MIGRATIONS: 'prisma/migrations/20261201000000_example/migration.sql',
  });
  try {
    assert.equal(run.status, 0, run.output);
    assert.match(run.calls, /git -C \S+ fetch origin/);
    assert.match(run.calls, /git -C \S+ diff --name-only abc1234\.\.origin\/main -- prisma\/migrations/);
    assert.match(run.evidence, /\| Previous SHA and config recorded for rollback \| [\d-]+ \| not run \| Rollback commit: abc1234/);
    assert.match(run.output, /1 database change/);
    assert.doesNotMatch(run.output, /Manual Deploy/);
    assert.equal(run.state, '');
  } finally {
    cleanup(run);
  }
});

test('OW1 stops when git does not know the live commit', () => {
  const run = runStep('OW1', ['', '2', 'abc1234'], { FAKE_GIT_UNKNOWN: '1' });
  try {
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Claude session/);
    assert.doesNotMatch(run.output, /Manual Deploy/);
  } finally {
    cleanup(run);
  }
});

test('OW1 fixes the cloud AI check with AI_LOCAL_ONLY=true and warns about saving', () => {
  const run = runStep('OW1', [
    '', // start
    '3', // deploy failed
    'abc1234', // live commit
    '5', // AI_LOCAL_ONLY/AI_CLOUD_INFERENCE
    'n', // no AI_CLOUD_INFERENCE setting already there
    '', // saved
    '', // deploy finished
    'y', // the new deploy shows the main commit
  ]);
  try {
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /AI_LOCAL_ONLY/);
    assert.match(run.output, /plain word true/);
    assert.match(run.output, /Never add AI_CLOUD_INFERENCE/);
    const save = run.output.indexOf('can start a deploy by itself');
    const deploy = run.output.indexOf('Manual Deploy');
    assert.ok(save > 0 && deploy > save, 'the save warning must come before the deploy');
    assert.match(run.output, /Sage's computer/);
    assert.match(run.evidence, /\| Deployed SHA matches the release \| [\d-]+ \| verified \|/);
    assert.match(run.state, /^OW1\tdone\t/m);
  } finally {
    cleanup(run);
  }
});

test('OW1 changes nothing for the demo and real student data check', () => {
  const run = runStep('OW1', ['', '3', 'abc1234', '4']);
  try {
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Change nothing/);
    assert.doesNotMatch(run.output, /Manual Deploy/);
    assert.equal(run.state, '');
  } finally {
    cleanup(run);
  }
});

test('OW3 waits for a safer key and never touches GitHub secrets', () => {
  const run = runStep('OW3', ['']);
  try {
    assert.equal(run.status, 0, run.output);
    assert.doesNotMatch(run.calls, /^gh /m);
    assert.match(run.output, /Nothing needs doing today/);
    assert.match(run.output, /do not paste the admin database address/i);
    assert.match(run.evidence, /\| Cron jobs registered and healthy \| [\d-]+ \| not run \| Waiting/);
    assert.equal(run.state, '');
  } finally {
    cleanup(run);
  }
});

test('OW2 asks about Auto-Deploy, records the box, and starts no run', () => {
  const run = runStep('OW2', ['', '1', '1']);
  try {
    assert.equal(run.status, 0, run.output);
    assert.doesNotMatch(run.calls, /workflow/);
    assert.match(run.output, /merge/);
    assert.match(run.output, /OpenRouter/);
    assert.doesNotMatch(run.output, /does not change the live website/);
    assert.match(run.evidence, /\| O-1: Whether a merge to main deploys on its own \| [\d-]+ \| verified \| Auto-Deploy: yes/);
    assert.match(run.evidence, /\| Benchmark result PRs allowed \| [\d-]+ \| not run \| Box ticked/);
    assert.equal(run.state, '');
  } finally {
    cleanup(run);
  }
});

test('O-1 uses region lists, refuses bad typed answers, and warns before showing an address', () => {
  const run = runStep('O-1', [
    '', // start
    '6', // Render: other
    'postgresql://postgres:hunter2@db.example.test:6543/postgres', // refused
    'Oregon!!', // refused: not letters, digits, spaces or hyphens
    'Mars-1', // accepted
    '3', // Supabase: East US (North Virginia)
    '2', // DATABASE_URL: no
    '2', // ADMIN_DATABASE_URL: no
  ]);
  try {
    assert.equal(run.status, 0, run.output);
    assert.ok(!run.output.includes('hunter2'), 'the refused answer was echoed');
    assert.ok(!run.evidence.includes('hunter2'));
    assert.ok(!run.evidence.includes('Oregon!!'));
    assert.match(run.evidence, /\| O-1: Render region recorded \| [\d-]+ \| verified \| Render region: Mars-1 \|/);
    assert.match(run.evidence, /\| O-1: Supabase region recorded \| [\d-]+ \| verified \| Supabase region: East US \(North Virginia\) \|/);
    assert.match(run.evidence, /\| O-1: Connection string mode recorded \| [\d-]+ \| verified \|/);
    assert.doesNotMatch(run.output, /What does Auto-Deploy say/);
    const warning = run.output.search(/not while sharing or recording your screen/);
    const reveal = run.output.indexOf('to show it on screen');
    assert.ok(warning > 0 && reveal > warning, 'the screen warning must come before the address is shown');
    assert.match(run.output, /last colon/);
    assert.deepEqual(run.calls, '', 'O-1 should run no tool');
  } finally {
    cleanup(run);
  }
});

test('O-6 refuses to start until OW1 is done', () => {
  const run = runStep('O-6', ['']);
  try {
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /after OW1 is done/);
    assert.equal(run.evidence, '');
  } finally {
    cleanup(run);
  }
});

test('a finished step is remembered and the next run starts at the first open step', () => {
  const first = runStep('O-1', ['', '1', '2', '1', '1']);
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
    assert.match(second.stdout, /Next: OW1:/);
    assert.match(second.stdout, /progress is saved/i);
    assert.doesNotMatch(second.stdout, /Stage \d\/6/, 'q should stop before any step starts');
  } finally {
    cleanup(first);
  }
});

test('no file in the change names the owner with a guessed pronoun', () => {
  for (const file of [script, helpers, path.join(here, '..', 'README.md')]) {
    const text = readFileSync(file, 'utf8');
    const owner = text.split('\n').filter((l) => /owner-steps|Britt/.test(l));
    for (const line of owner) assert.doesNotMatch(line, /\b(he|him|his|she|her)\b/i, `${file}: ${line}`);
  }
});

