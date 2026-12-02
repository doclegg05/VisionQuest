/**
 * MON2 owner step: scripts/cron-monitor-key.mjs makes the Cron Health key
 * without anyone typing or seeing the password. It prints one ALTER ROLE
 * statement carrying the SCRAM-SHA-256 verifier Postgres stores, and hands the
 * connection string to `gh secret set` on standard input.
 *
 * The verifier is checked against the SCRAM-SHA-256 example in RFC 7677,
 * section 3 (user "user", password "pencil", salt "W22ZaJ0SNY7soEsUEjb6gQ==",
 * 4096 iterations): the StoredKey and ServerKey the script derives must
 * reproduce the example's ClientProof and ServerSignature.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import {
  alterRoleStatement,
  buildConnectionString,
  runKeySetup,
  scramKeys,
  scramSha256Verifier,
  validUntilDate,
} from "../../scripts/cron-monitor-key.mjs";

const RFC_SALT = Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64");
const RFC_AUTH_MESSAGE = [
  "n=user,r=rOprNGfwEbeRWgbNEkqO",
  "r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096",
  "c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0",
].join(",");

/** 32 fixed bytes standing in for crypto.randomBytes, so the password is known to the test only. */
const fixedBytes = (size: number) => Buffer.alloc(size, 7);
const NOW = new Date("2026-12-01T12:00:00Z");

function recorder() {
  const lines: string[] = [];
  return { lines, write: (text: string) => void lines.push(text) };
}

describe("SCRAM-SHA-256 verifier", () => {
  it("reproduces RFC 7677's ClientProof and ServerSignature", () => {
    const { clientKey, storedKey, serverKey } = scramKeys("pencil", RFC_SALT, 4096);
    const clientSignature = createHmac("sha256", storedKey).update(RFC_AUTH_MESSAGE).digest();
    const proof = Buffer.from(clientKey.map((byte: number, i: number) => byte ^ clientSignature[i]));
    const serverSignature = createHmac("sha256", serverKey).update(RFC_AUTH_MESSAGE).digest();
    assert.equal(proof.toString("base64"), "dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=");
    assert.equal(serverSignature.toString("base64"), "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=");
  });

  it("has the form Postgres stores", () => {
    const verifier = scramSha256Verifier("pencil", RFC_SALT, 4096);
    assert.match(verifier, /^SCRAM-SHA-256\$4096:W22ZaJ0SNY7soEsUEjb6gQ==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/);
  });
});

describe("statement and connection string", () => {
  it("prints one ALTER ROLE with the verifier and a date about a year out", () => {
    assert.equal(validUntilDate(NOW), "2027-12-01");
    assert.equal(
      alterRoleStatement("SCRAM-SHA-256$4096:abc$def:ghi", "2027-12-01"),
      "ALTER ROLE vq_cron_monitor WITH LOGIN PASSWORD 'SCRAM-SHA-256$4096:abc$def:ghi' VALID UNTIL '2027-12-01';",
    );
  });

  it("URL-encodes the password and requires TLS", () => {
    const password = ["a/b", "+c=", "#d"].join("");
    const url = buildConnectionString({ password, host: "aws-0-us-east-1.pooler.supabase.com", ref: "abcdefghijklmnopqrst" });
    assert.equal(
      url,
      `postgresql://vq_cron_monitor.abcdefghijklmnopqrst:${encodeURIComponent(password)}@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require`,
    );
    assert.equal(decodeURIComponent(new URL(url).password), password);
  });

  it("refuses a host or project ref that does not look like one", () => {
    assert.throws(() => buildConnectionString({ password: "x", host: "evil.example.com/x?", ref: "abcdefghijklmnopqrst" }), /pooler host/);
    assert.throws(() => buildConnectionString({ password: "x", host: "aws-0-us-east-1.pooler.supabase.com", ref: "a b" }), /project ref/);
  });
});

describe("runKeySetup", () => {
  const answers = ["aws-0-us-east-1.pooler.supabase.com", "abcdefghijklmnopqrst"];
  const password = fixedBytes(32).toString("base64url");

  async function run(dryRun: boolean) {
    const out = recorder();
    const err = recorder();
    const calls: Array<{ args: readonly string[]; stdin: string }> = [];
    let asked = 0;
    const code = await runKeySetup({
      dryRun,
      prompt: async () => answers[asked++],
      runGh: async (args: readonly string[], stdin: string) => {
        calls.push({ args, stdin });
        return 0;
      },
      out: out.write,
      err: err.write,
      randomBytes: fixedBytes,
      now: () => NOW,
    });
    return { code, out: out.lines.join("\n"), err: err.lines.join("\n"), calls };
  }

  it("gives gh the connection string on standard input, never in its arguments", async () => {
    const { code, calls } = await run(false);
    assert.equal(code, 0);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].args, ["secret", "set", "CRON_CHECK_DATABASE_URL", "--env", "cron-health", "--repo", "doclegg05/VisionQuest"]);
    assert.equal(calls[0].stdin, buildConnectionString({ password, host: answers[0], ref: answers[1] }));
    assert.ok(!calls[0].args.join(" ").includes(password));
  });

  it("prints the ALTER ROLE statement and never the password or the connection string", async () => {
    const { out, err, calls } = await run(false);
    assert.match(out, /^ALTER ROLE vq_cron_monitor WITH LOGIN PASSWORD 'SCRAM-SHA-256\$4096:/m);
    for (const secret of [password, encodeURIComponent(password), calls[0].stdin]) {
      assert.ok(!out.includes(secret), "stdout holds a secret");
      assert.ok(!err.includes(secret), "stderr holds a secret");
    }
  });

  it("the dry run runs nothing and prints only with a fixed fake password", async () => {
    const out = recorder();
    let ghCalls = 0;
    let randomCalls = 0;
    const code = await runKeySetup({
      dryRun: true,
      prompt: async () => {
        throw new Error("the dry run asks nothing");
      },
      runGh: async () => {
        ghCalls += 1;
        return 0;
      },
      out: out.write,
      err: out.write,
      randomBytes: (size: number) => {
        randomCalls += 1;
        return fixedBytes(size);
      },
      now: () => NOW,
    });
    assert.equal(code, 0);
    assert.equal(ghCalls, 0);
    assert.equal(randomCalls, 0, "the dry run uses its fixed fake password, not a real one");
    const text = out.lines.join("\n");
    assert.match(text, /DRY RUN/);
    // The fake password is public, so its statement is commented out and already expired.
    assert.match(text, /^-- ALTER ROLE vq_cron_monitor WITH LOGIN PASSWORD 'SCRAM-SHA-256\$4096:[^']+' VALID UNTIL '1970-01-01';$/m);
    assert.doesNotMatch(text, /^ALTER ROLE/m);
    assert.match(text, /gh secret set CRON_CHECK_DATABASE_URL --env cron-health --repo doclegg05\/VisionQuest/);
  });

  it("stops with exit 1 when gh fails, and says so without the secret", async () => {
    const err = recorder();
    let asked = 0;
    const code = await runKeySetup({
      dryRun: false,
      prompt: async () => answers[asked++],
      runGh: async () => 1,
      out: () => undefined,
      err: err.write,
      randomBytes: fixedBytes,
      now: () => NOW,
    });
    assert.equal(code, 1);
    assert.match(err.lines.join("\n"), /gh secret set failed/);
    assert.ok(!err.lines.join("\n").includes(password));
  });
});
