#!/usr/bin/env node
/**
 * Owner step OW3 (MON2): make the Cron Health key without anyone typing,
 * seeing or storing the password.
 *
 *   node scripts/cron-monitor-key.mjs            # once, in your own terminal
 *   node scripts/cron-monitor-key.mjs --dry-run  # prints what it would do; runs nothing
 *
 * It generates a random password (32 bytes from crypto.randomBytes) and prints
 * one statement to paste into the Supabase SQL editor:
 *
 *   ALTER ROLE vq_cron_monitor WITH LOGIN PASSWORD 'SCRAM-SHA-256$4096:...' VALID UNTIL '<a year out>';
 *
 * The quoted value is the SCRAM-SHA-256 verifier Postgres stores, not the
 * password: Postgres keeps a string in that form as is, and the password
 * cannot be recovered from it. Then it asks for the Session pooler host and
 * the project ref (neither is secret), builds the connection string, and
 * hands it to `gh secret set CRON_CHECK_DATABASE_URL --env cron-health` on
 * standard input. The password and the connection string are never printed,
 * logged or written to a file, and never passed as a command argument.
 *
 * Cryptography: Node's built-in crypto only. randomBytes for the password and
 * the salt; pbkdf2Sync (HMAC-SHA-256, 4096 iterations, 32 bytes) for
 * SaltedPassword (RFC 5802 Hi()); createHmac("sha256") for ClientKey and
 * ServerKey; createHash("sha256") for StoredKey. Tested against RFC 7677,
 * section 3, in src/lib/cron-monitor-key.test.ts.
 *
 * The password is base64url text, so SASLprep leaves it unchanged.
 */
import { spawn } from "node:child_process";
import { createHash, createHmac, pbkdf2Sync, randomBytes as cryptoRandomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

const ROLE = "vq_cron_monitor";
const ITERATIONS = 4096;
const PASSWORD_BYTES = 32;
const SALT_BYTES = 16;
const VALID_DAYS = 365;
const GH_ARGS = Object.freeze(["secret", "set", "CRON_CHECK_DATABASE_URL", "--env", "cron-health", "--repo", "doclegg05/VisionQuest"]);
const POOLER_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.pooler\.supabase\.com$/;
const PROJECT_REF = /^[a-z0-9]{10,40}$/;
/** Shown by --dry-run in place of a real password; never used for a real key. */
const DRY_RUN_PASSWORD = "dry-run-fake-password-not-a-key";
/** The dry run's statement expires before it could be used, in case someone pastes it anyway. */
const EXPIRED = "1970-01-01";

/**
 * RFC 5802 key derivation for SCRAM-SHA-256.
 * @param {string} password @param {Buffer} salt @param {number} iterations
 * @returns {{ clientKey: Buffer, storedKey: Buffer, serverKey: Buffer }}
 */
export function scramKeys(password, salt, iterations) {
  const saltedPassword = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", saltedPassword).update("Client Key").digest();
  const serverKey = createHmac("sha256", saltedPassword).update("Server Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  return { clientKey, storedKey, serverKey };
}

/** The string Postgres stores in pg_authid.rolpassword for a SCRAM-SHA-256 password. */
export function scramSha256Verifier(password, salt, iterations = ITERATIONS) {
  const { storedKey, serverKey } = scramKeys(password, salt, iterations);
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

/** @param {Date} now @returns {string} YYYY-MM-DD, VALID_DAYS after now (UTC) */
export function validUntilDate(now) {
  return new Date(now.getTime() + VALID_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function alterRoleStatement(verifier, validUntil) {
  return `ALTER ROLE ${ROLE} WITH LOGIN PASSWORD '${verifier}' VALID UNTIL '${validUntil}';`;
}

/** Session pooler connection string; the pooler names the project in the user. */
export function buildConnectionString({ password, host, ref }) {
  if (!POOLER_HOST.test(host)) throw new Error("That does not look like a Supabase pooler host (…pooler.supabase.com).");
  if (!PROJECT_REF.test(ref)) throw new Error("That does not look like a Supabase project ref (lowercase letters and digits).");
  return `postgresql://${ROLE}.${ref}:${encodeURIComponent(password)}@${host}:5432/postgres?sslmode=require`;
}

function printDryRun({ out, now }) {
  const verifier = scramSha256Verifier(DRY_RUN_PASSWORD, Buffer.alloc(SALT_BYTES));
  out("DRY RUN: nothing is generated, asked, stored or run. A real run would:");
  out(`1. Generate a random password (never shown) and print this statement, valid until ${validUntilDate(now)}.`);
  out("   Shown here for the fake password, commented out and already expired, because that password is public:");
  out(`-- ${alterRoleStatement(verifier, EXPIRED)}`);
  out("2. Ask for the Session pooler host and the project ref.");
  out(`3. Run: gh ${GH_ARGS.join(" ")}  (connection string on standard input)`);
  return 0;
}

/**
 * @param {object} io
 * @param {boolean} io.dryRun
 * @param {(question: string) => Promise<string>} io.prompt
 * @param {(args: readonly string[], stdin: string) => Promise<number>} io.runGh
 * @param {(text: string) => void} io.out
 * @param {(text: string) => void} io.err
 * @param {(size: number) => Buffer} io.randomBytes
 * @param {() => Date} io.now
 * @returns {Promise<number>} exit code
 */
export async function runKeySetup({ dryRun, prompt, runGh, out, err, randomBytes, now }) {
  if (dryRun) return printDryRun({ out, now: now() });

  const password = randomBytes(PASSWORD_BYTES).toString("base64url");
  const verifier = scramSha256Verifier(password, randomBytes(SALT_BYTES));
  out("Paste this one statement into the Supabase SQL editor and run it:");
  out("");
  out(alterRoleStatement(verifier, validUntilDate(now())));
  out("");

  let connection;
  try {
    const host = (await prompt("Session pooler host (from the dashboard's Connect panel): ")).trim();
    const ref = (await prompt("Project ref: ")).trim();
    connection = buildConnectionString({ password, host, ref });
  } catch (error) {
    err(`Stopped: ${error instanceof Error ? error.message : "could not read the answers"} Nothing was stored.`);
    return 1;
  }

  const code = await runGh(GH_ARGS, connection);
  if (code !== 0) {
    err(`gh secret set failed (exit ${code}). Nothing usable was stored; run this script again.`);
    return 1;
  }
  out("Stored CRON_CHECK_DATABASE_URL in the cron-health environment.");
  out("If the statement above was not run in the SQL editor yet, run it now; the stored key works only after it.");
  return 0;
}

/** Runs gh with the value on stdin and nothing secret in argv or the environment. */
function spawnGh(args, stdin) {
  return new Promise((resolve) => {
    const child = spawn("gh", [...args], { stdio: ["pipe", "ignore", "inherit"] });
    child.on("error", () => resolve(127));
    child.on("close", (code) => resolve(code ?? 1));
    child.stdin.end(stdin);
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const rl = dryRun ? null : createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await runKeySetup({
      dryRun,
      prompt: (question) => rl.question(question),
      runGh: spawnGh,
      out: (text) => process.stdout.write(`${text}\n`),
      err: (text) => process.stderr.write(`${text}\n`),
      randomBytes: cryptoRandomBytes,
      now: () => new Date(),
    });
  } finally {
    rl?.close();
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().then((code) => {
    process.exitCode = code;
  });
}
