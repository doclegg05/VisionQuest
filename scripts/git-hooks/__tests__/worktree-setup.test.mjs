import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const SCRIPT = resolve(import.meta.dirname, '..', '..', 'worktree-setup.sh');
const CLIENT = 'node_modules/.prisma/client/index.d.ts';
// Stands in for prisma generate: builds the client next to itself.
const FAKE_PRISMA = "require('node:fs').writeFileSync(require('node:path').join(__dirname, '../../.prisma/client/index.d.ts'), 'from the worktree');";

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** A main checkout with installed packages, and a bare worktree of it. */
function withWorktree(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'worktree-setup-'));
  const main = join(dir, 'main');
  const worktree = join(dir, 'worktree');
  const env = {
    ...process.env,
    HOME: join(dir, 'home'),
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
  };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: main, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  try {
    mkdirSync(main);
    git('init', '-q');
    put(join(main, 'package-lock.json'), '{"lock":1}');
    put(join(main, '.gitignore'), 'node_modules\n');
    git('add', '.');
    git('commit', '-q', '-m', 'one');
    git('worktree', 'add', '-q', worktree);
    put(join(main, CLIENT), 'from main');
    put(join(main, 'node_modules/prisma/build/index.js'), FAKE_PRISMA);
    const run = (cwd = worktree) => spawnSync('bash', [SCRIPT], { cwd, env, encoding: 'utf8' });
    /** Makes every copy also report that the sandbox refused `file`. */
    const refuse = (file) => {
      const bin = join(dir, 'bin');
      put(join(bin, 'cp'), `#!/bin/sh\nPATH="${process.env.PATH}"\ncp "$@"\necho "cp: ${file}: clonefile failed: Operation not permitted" >&2\nexit 1\n`);
      chmodSync(join(bin, 'cp'), 0o755);
      env.PATH = `${bin}:${process.env.PATH}`;
    };
    fn({ main, worktree, run, refuse });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('gives the worktree its own packages and client, and leaves main alone', () => {
  withWorktree(({ main, worktree, run }) => {
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(worktree, CLIENT), 'utf8'), 'from the worktree');
    assert.equal(readFileSync(join(main, CLIENT), 'utf8'), 'from main');
  });
});

test('refuses to run in the main checkout', () => {
  withWorktree(({ main, run }) => {
    const r = run(main);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /main checkout/);
    assert.equal(readFileSync(join(main, CLIENT), 'utf8'), 'from main');
  });
});

test('leaves packages that are already here untouched', () => {
  withWorktree(({ worktree, run }) => {
    put(join(worktree, 'node_modules/mine.txt'), 'keep');
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /already has node_modules/);
    assert.equal(readFileSync(join(worktree, 'node_modules/mine.txt'), 'utf8'), 'keep');
  });
});

test('stops when the lockfiles differ', () => {
  withWorktree(({ worktree, run }) => {
    put(join(worktree, 'package-lock.json'), '{"lock":2}');
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /package-lock\.json differs/);
    assert.equal(existsSync(join(worktree, 'node_modules')), false);
  });
});

test('removes its half-made clone when generate fails', () => {
  withWorktree(({ main, worktree, run }) => {
    put(join(main, 'node_modules/prisma/build/index.js'), 'process.exit(1);');
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /prisma generate failed/);
    assert.equal(existsSync(join(worktree, 'node_modules')), false);
  });
});

test('fails loudly when the main client changed meanwhile', () => {
  withWorktree(({ main, run }) => {
    put(join(main, 'node_modules/prisma/build/index.js'), `require('node:fs').writeFileSync(${JSON.stringify(join(main, CLIENT))}, 'clobbered');`);
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /main checkout's Prisma client changed/);
  });
});

test('goes on without the settings files the sandbox refuses to write', () => {
  withWorktree(({ worktree, run, refuse }) => {
    refuse('/w/node_modules/es-abstract/.claude/settings.local.json');
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(worktree, CLIENT), 'utf8'), 'from the worktree');
  });
});

test('stops when any other file is refused', () => {
  withWorktree(({ worktree, run, refuse }) => {
    refuse('/w/node_modules/react/index.js');
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /clone is incomplete/);
    assert.equal(existsSync(join(worktree, 'node_modules')), false);
  });
});
