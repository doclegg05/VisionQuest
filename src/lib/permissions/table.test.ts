import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { readSourceText } from "../source-file.test-support";
import path from "node:path";
import { describe, it } from "node:test";
import { FINDINGS, FINDING_IDS } from "./findings";
import { RECORD_LABELS, ROLE_COLUMNS, ROLE_LABELS } from "./labels";
import { ADMIN_CLIENT_GROUPS, ADMIN_CLIENT_NOT_CALL_SITES } from "./limits";
import { REASONS } from "./reasons";
import { RECORD_SHAPE, RECORD_TABLES, SHAPES, UNCLASSIFIED_MODELS } from "./records";
import { reachesBeyondSelf, renderWhoCanDoWhat, renderWhyEachRole, summaryCell } from "./render-doc";
import { Prisma } from "@prisma/client";
import { checkSnapshot, disagreements, parseSnapshot, shapeFor, shapesOf } from "./rls-compare";
import { RLS_SHAPES, type RlsShapeName } from "./rls-model";
import { RLS_TABLES } from "./rls-tables";
import { UNPROBED_RECORD_FINDINGS } from "./rls-unprobed";
import { policySignature, readFinalPolicies, readRlsEnabledTables } from "./rls-policy-text";
import { PERMISSION_TABLE, cellFor } from "./table";
import { ACTIONS, RECORD_TYPES, ROLES, isRecordType, isRole } from "./vocabulary";

const ROOT = process.cwd();

/** Every model the generated client knows (the compile-time twin is EVERY_MODEL_IS_CLASSIFIED in records.ts). */
function schemaModels(): string[] {
  return Object.values(Prisma.ModelName);
}

function tablesBehindRecordTypes(): Set<string> {
  return new Set(RECORD_TYPES.flatMap((type): readonly string[] => RECORD_TABLES[type]));
}

describe("permission table", () => {
  it("has a cell for every record type, role and action, and nothing else", () => {
    assert.deepEqual(Object.keys(PERMISSION_TABLE).sort(), [...RECORD_TYPES].sort());
    for (const type of RECORD_TYPES) {
      assert.deepEqual(Object.keys(PERMISSION_TABLE[type]).sort(), [...ROLES].sort(), type);
      for (const role of ROLES) {
        assert.deepEqual(Object.keys(PERMISSION_TABLE[type][role]).sort(), [...ACTIONS].sort(), `${type} ${role}`);
      }
    }
  });

  it("gives every record type a shape", () => {
    for (const type of RECORD_TYPES) assert.ok(SHAPES.includes(RECORD_SHAPE[type]), type);
  });

  it("answers the instructor-reads-chat question as the code does: yes, through the archive and AI Review", () => {
    assert.deepEqual(cellFor("teacher", "chatTranscript", "read").map((grant) => grant.kind), ["self", "my-classes"]);
    assert.deepEqual(cellFor("teacher", "chatTranscript", "export").map((grant) => grant.kind), ["my-classes"]);
  });

  it("gives the audit log and AI settings to admins only", () => {
    for (const role of ROLES) {
      const expected = role === "admin" ? ["all"] : [];
      assert.deepEqual(cellFor(role, "auditLog", "read").map((grant) => grant.kind), expected, role);
      assert.deepEqual(cellFor(role, "aiSettings", "read").map((grant) => grant.kind), expected, role);
    }
  });
});

describe("every table in the schema is classified", () => {
  it("each model is behind a record type or listed as not classified, with a reason", () => {
    const behind = tablesBehindRecordTypes();
    const unclassified = new Set(Object.keys(UNCLASSIFIED_MODELS));
    const missing = schemaModels().filter((model) => !behind.has(model) && !unclassified.has(model));
    assert.deepEqual(missing, [], "models nobody has classified");
  });

  it("no model is both classified and listed as not classified, and every listed model exists", () => {
    const models = new Set(schemaModels());
    const behind = tablesBehindRecordTypes();
    for (const model of Object.keys(UNCLASSIFIED_MODELS)) {
      assert.ok(models.has(model), `${model} is not in the schema`);
      assert.equal(behind.has(model), false, `${model} is both classified and not`);
    }
  });
});

describe("RLS model", () => {
  const policies = readFinalPolicies(ROOT);

  it("covers every table behind a record type", () => {
    const missing = [...tablesBehindRecordTypes()].filter((table) => !Object.keys(RLS_TABLES).includes(table));
    assert.deepEqual(missing, []);
  });

  it("puts a table in a shape only when its policy text equals the probe table's", () => {
    for (const [table, entry] of Object.entries(RLS_TABLES)) {
      if (entry.status !== "shape") continue;
      const shape: RlsShapeName = entry.shape;
      assert.equal(
        policySignature(policies, table),
        policySignature(policies, RLS_SHAPES[shape].probe),
        `${table} does not share ${RLS_SHAPES[shape].probe}'s policies (${shape})`,
      );
    }
  });

  it("finds policies for every probed table", () => {
    for (const shape of Object.values(RLS_SHAPES)) {
      assert.notEqual(policySignature(policies, shape.probe), "", shape.probe);
    }
  });

  it("leaves row-level security switched on for every table behind a record type", () => {
    const enabled = readRlsEnabledTables(ROOT);
    const off = Object.keys(RLS_TABLES).filter((table) => !enabled.has(table));
    assert.deepEqual(off, [], "tables whose policies would mean nothing");
  });

});

describe("where the database and the routes disagree", () => {
  it("pins every place the database and the routes disagree (rls-disagreements.json)", () => {
    const file = path.join(ROOT, "src", "lib", "permissions", "rls-disagreements.json");
    const snapshot = parseSnapshot(JSON.parse(readFileSync(file, "utf8")));
    assert.deepEqual(
      checkSnapshot(snapshot, disagreements()),
      [],
      "run scripts/permissions/write-rls-disagreements.ts to see the problems; a changed entry must be edited by hand after review",
    );
  });

  it("names a shape for each record type's tables where the table answers by record type", () => {
    for (const type of RECORD_TYPES) {
      for (const table of RECORD_TABLES[type]) {
        const entry = RLS_TABLES[table];
        if (entry.status === "by-record-type") assert.ok(shapeFor(type, table), `${type} ${table}`);
      }
    }
  });
});

describe("record types the database test cannot check", () => {
  const unprobed = RECORD_TYPES.filter((type) => shapesOf(type).length === 0);

  it("lists exactly the record types with no probed table", () => {
    assert.deepEqual(Object.keys(UNPROBED_RECORD_FINDINGS).sort(), [...unprobed].sort());
  });

  it("names a finding for every role holding any grant on one", () => {
    for (const type of unprobed) {
      const named = UNPROBED_RECORD_FINDINGS[type] ?? {};
      const holders = ROLES.filter((role) => ACTIONS.some((action) => cellFor(role, type, action).length > 0));
      assert.deepEqual(Object.keys(named).sort(), [...holders].sort(), type);
    }
  });
});

describe("findings", () => {
  it("cover every id exactly once", () => {
    assert.deepEqual(FINDINGS.map((finding) => finding.id).sort(), [...FINDING_IDS].sort());
  });
});

describe("the admin client list", () => {
  function walk(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  }

  it("names every file under src/ that uses prismaAdmin", () => {
    const src = path.join(ROOT, "src");
    const using = walk(src)
      .filter((file) => !/\.test\.tsx?$|test-db\.ts$|fake-db\.ts$/.test(file))
      .filter((file) => !file.includes(`${path.sep}permissions${path.sep}`))
      .filter((file) => readFileSync(file, "utf8").includes("prismaAdmin"))
      .map((file) => path.relative(src, file).split(path.sep).join("/"));
    const listed = new Set([...ADMIN_CLIENT_GROUPS.flatMap((group) => group.files), ...ADMIN_CLIENT_NOT_CALL_SITES]);
    const unlisted = using.filter((file) => !listed.has(file)).sort();
    assert.deepEqual(
      unlisted,
      [],
      `These files under src/ use prismaAdmin, which skips row-level security, but are not declared: ${unlisted.join(", ")}. ` +
        "To fix: open src/lib/permissions/limits.ts and add each path, relative to src/ (for example \"lib/my-feature.ts\"), " +
        "to the `files` list of the ADMIN_CLIENT_GROUPS entry that describes what the file does, or add a new entry with a " +
        "plain-words `what` and `limits` line. If the file only mentions prismaAdmin in a comment or a test helper, add it to " +
        "ADMIN_CLIENT_NOT_CALL_SITES instead. Then regenerate the owner's page: node --import tsx scripts/permissions/write-who-can-do-what.ts",
    );
    const stale = [...listed].filter((file) => !using.includes(file)).sort();
    assert.deepEqual(
      stale,
      [],
      `These files are declared in ADMIN_CLIENT_GROUPS (src/lib/permissions/limits.ts) but no longer use prismaAdmin: ${stale.join(", ")}. ` +
        "Remove them from that list and regenerate the owner's page.",
    );
  });
});

describe("labels and reasons", () => {
  it("has one page column per role", () => {
    assert.deepEqual([...ROLE_COLUMNS].sort(), [...ROLES].sort());
    assert.equal(new Set(ROLE_COLUMNS).size, ROLES.length);
  });

  it("gives reasons only for access beyond the role's own records", () => {
    for (const [role, byType] of Object.entries(REASONS)) {
      assert.ok(isRole(role), role);
      for (const type of Object.keys(byType)) {
        assert.ok(isRecordType(type), type);
        assert.ok(reachesBeyondSelf(role, type), `${role} ${type} has a reason but no such access`);
      }
    }
  });

  it("never shows a staff role as Own on the summary table", () => {
    for (const role of ROLES.filter((name) => name !== "student")) {
      for (const type of RECORD_TYPES) assert.equal(/\bOwn\b/.test(summaryCell(role, type)), false, `${role} ${type}`);
    }
  });
});

describe("generated pages", () => {
  const read = (name: string) => readSourceText(path.join(ROOT, "docs", "permissions", name));
  const pages: Array<[string, () => string]> = [
    ["who-can-do-what.md", renderWhoCanDoWhat],
    ["why-each-role-needs-access.md", renderWhyEachRole],
  ];

  for (const [name, render] of pages) {
    it(`${name} matches the data (regenerate with scripts/permissions/write-who-can-do-what.ts)`, () => {
      assert.equal(read(name), render());
    });

    it(`${name} uses no em dashes and no code names`, () => {
      const page = read(name);
      assert.equal(page.includes("—"), false);
      // Record types that are plain English words ("employers", "appointments") may appear as words.
      for (const type of RECORD_TYPES.filter((name) => /[A-Z]/.test(name))) {
        assert.equal(new RegExp(`\\b${type}\\b`).test(page), false, type);
      }
      assert.equal(/program_coordinator|my-classes|my-region|`/.test(page), false);
      // No file of this module may be named on the owner's pages (rls-model, rls-tables, ...). Single-word
      // names such as "limits" or "table" are ordinary English and are left out.
      const moduleNames = readdirSync(path.join(ROOT, "src", "lib", "permissions"))
        .map((file) => file.replace(/\..*$/, ""))
        .filter((name) => name.includes("-"));
      for (const name of moduleNames) assert.equal(page.includes(name), false, name);
    });
  }

  it("names every record type and role on the owner's page", () => {
    const page = read("who-can-do-what.md");
    for (const type of RECORD_TYPES) assert.ok(page.includes(RECORD_LABELS[type]), type);
    for (const role of ROLES) assert.ok(page.includes(ROLE_LABELS[role]), role);
  });

  it("leads the surprises with the chat finding", () => {
    const page = read("who-can-do-what.md");
    const section = page.slice(page.indexOf("## Things the code does today"));
    assert.ok(section.split("\n").find((line) => line.startsWith("- "))?.includes("whole of a student's chats"));
  });
});

