// Pure helpers for check-unwired-tests.mjs: which tracked test files does a
// GitHub workflow actually run? A file counts as reached when a workflow `run:`
// line names it, or matches it with a glob, directly or through the npm
// scripts it calls, or through a script it runs that names the file.

export const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
// A database suite skips itself without its flag, so a glob that loads it in
// `npm test` proves nothing. It must be named on its own.
const DB_TEST = /\.db\.test\.[cm]?[jt]sx?$/;

/** The text of every `run:` step value in a workflow file, comments dropped. */
export function extractRunCommands(yaml) {
  const lines = yaml.split(/\r?\n/);
  const runs = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
    if (!match || lines[i].trimStart().startsWith("#")) continue;
    const value = match[2].trim();
    if (!/^[|>][-+]?$/.test(value)) {
      runs.push(value.replace(/\s+#.*$/, ""));
      continue;
    }
    const keyIndent = match[1].length + (lines[i].trimStart().startsWith("- ") ? 2 : 0);
    const body = [];
    while (i + 1 < lines.length) {
      const next = lines[i + 1];
      const indent = next.length - next.trimStart().length;
      if (next.trim() !== "" && indent <= keyIndent) break;
      body.push(next.trim());
      i += 1;
    }
    // A literal block (|) keeps its line breaks; a folded one (>) is one line.
    const kept = body.filter((line) => !line.startsWith("#"));
    runs.push(kept.join(value.startsWith(">") ? " " : "\n").replace(/ {2,}/g, " ").trim());
  }
  return runs;
}

/** The commands plus the body of every npm script they reach, each once. */
export function expandNpmScripts(commands, scripts) {
  const out = [...commands];
  const seen = new Set();
  const queue = [...commands];
  while (queue.length > 0) {
    const command = queue.shift();
    const names = [...command.matchAll(/\bnpm\s+(?:run(?:-script)?\s+(?:--?[\w-]+\s+)*([\w:.-]+)|(test|t)\b)/g)];
    for (const [, run, testAlias] of names) {
      const name = run ?? (testAlias ? "test" : null);
      if (!name || seen.has(name) || scripts[name] === undefined) continue;
      seen.add(name);
      out.push(scripts[name]);
      queue.push(scripts[name]);
    }
  }
  return out;
}

/** Repository scripts the commands run with node or tsx (not test runners). */
export function scriptsInvoked(commands) {
  const found = new Set();
  const pattern = /\b(?:node|tsx)\s+(?:--[\w-]+(?:\s+tsx)?\s+)*((?:\.\/)?scripts\/[\w./-]+\.[cm]?[jt]s)\b/g;
  for (const command of commands) {
    for (const [, file] of command.matchAll(pattern)) {
      if (!TEST_FILE.test(file)) found.add(file.replace(/^\.\//, ""));
    }
  }
  return [...found];
}

// Splits a command into words, noting whether any part of a word was quoted.
function words(command) {
  const out = [];
  const joined = command.replace(/\\\n/g, " ");
  for (const [raw] of joined.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)) {
    const quoted = /["']/.test(raw);
    for (const part of raw.replace(/["']/g, "").split(/[\s;,]+|&&/)) {
      // Brackets and parentheses come from code literals in a script's source.
      const text = part.replace(/^[([{]+/, "").replace(/[)\]}]+$/, "").replace(/^\.\//, "");
      if (text) out.push({ text, quoted });
    }
  }
  return out;
}

function globToRegex(glob, { globstar }) {
  let source = "";
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === "*" && glob[i + 1] === "*") {
      const slash = glob[i + 2] === "/";
      source += globstar ? (slash ? "(?:.*/)?" : ".*") : "[^/]*";
      i += slash && globstar ? 2 : 1;
    } else if (ch === "*") source += "[^/]*";
    else if (ch === "?") source += "[^/]";
    else source += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}

function matchWord(word, files) {
  if (!/[*?]/.test(word.text)) return files.filter((file) => file === word.text);
  const glob = (globstar) => files.filter((file) => globToRegex(word.text, { globstar }).test(file));
  if (word.quoted) return glob(true).filter((file) => !DB_TEST.test(file));
  // Unquoted: the shell expands it first, where ** is just *. Only when the
  // shell matches nothing does the runner receive the pattern itself.
  const shell = glob(false);
  return (shell.length > 0 ? shell : glob(true)).filter((file) => !DB_TEST.test(file));
}

/** Every file in `files` that the commands run. */
export function filesReached(commands, files) {
  const reached = new Set();
  for (const command of commands) {
    for (const line of command.replace(/\\\n/g, " ").split("\n")) {
      const lineWords = words(line);
      for (const word of lineWords) {
        if (word.text.includes("/")) for (const file of matchWord(word, files)) reached.add(file);
      }
      const playwright = /\bplaywright(?:\/test\/cli\.js)?["']?\s+(?:["']?)test\b/.test(line);
      const named = lineWords.some((w) => w.text.includes("$") || TEST_FILE.test(w.text) || w.text.startsWith("e2e/"));
      if (playwright && !named) {
        for (const file of files) if (file.startsWith("e2e/") && TEST_FILE.test(file)) reached.add(file);
      }
    }
  }
  return reached;
}

/** The committed list: `path<TAB>reason` per line, `#` for comments. */
export function parseUnwiredList(text) {
  const list = new Map();
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const [file, ...rest] = line.split("\t");
    const reason = rest.join("\t").trim();
    if (!reason) throw new Error(`unwired-tests list: "${file.trim()}" has no reason after a tab`);
    list.set(file.trim(), reason);
  }
  return list;
}

/** Files neither reached nor listed, and list entries that no longer belong. */
export function findUnwired({ files, reached, list }) {
  const tracked = new Set(files);
  return {
    unwired: files.filter((file) => !reached.has(file) && !list.has(file)).sort(),
    listedButReached: [...list.keys()].filter((file) => reached.has(file)).sort(),
    listedButMissing: [...list.keys()].filter((file) => !tracked.has(file)).sort(),
  };
}
