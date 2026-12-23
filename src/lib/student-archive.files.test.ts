/* eslint-disable @typescript-eslint/no-explicit-any -- mock scaffolding stands in for archiver, db, storage and the logger. */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

import { studentLogKey } from "./log-keys";
import { ArchiveTooLargeError } from "./student-archive-error";

/**
 * The archive is made before a student is offboarded, so it must hold every
 * file the student has, and it must say so when one is not in it.
 *
 * It used to copy only two upload categories, and it skipped a file it could
 * not download without a word: the manifest listed only what got in.
 */

const appended: Array<{ name: string; content: unknown }> = [];
let piped: { end: () => void } | null = null;
const archiveStub = {
  pipe: (destination: { end: () => void }) => {
    piped = destination;
  },
  append: (content: unknown, options: { name: string }) => {
    appended.push({ name: options.name, content });
  },
  finalize: async () => {
    piped?.end();
  },
  on: () => undefined,
};
mock.module("archiver", { defaultExport: () => archiveStub });

let student: Record<string, unknown> | null = null;
mock.module("./db", {
  namedExports: { prisma: { student: { findUnique: async () => student } } },
});

/** What storage does with each key. A key that is not named here downloads. */
let storage: Record<string, "absent" | "fails" | "fails-once"> = {};
/** What every file holds, when a test cares about its size. */
let contents: Buffer | null = null;
const downloadMock = mock.fn(async (key: string) => {
  const state = storage[key];
  if (state === "absent") return null;
  if (state === "fails") throw new Error("storage is down");
  if (state === "fails-once") {
    delete storage[key];
    throw new Error("storage is down");
  }
  return { buffer: contents ?? Buffer.from(`bytes of ${key}`), mimeType: "application/pdf" };
}) as any;
const uploadMock = mock.fn(async () => undefined) as any;
mock.module("./storage", {
  namedExports: { downloadFile: downloadMock, uploadFile: uploadMock },
});

const warnMock = mock.fn() as any;
const errorMock = mock.fn() as any;
mock.module("./logger", {
  namedExports: {
    logger: { debug: mock.fn(), info: mock.fn(), warn: warnMock, error: errorMock },
  },
});

let generateStudentArchive: typeof import("./student-archive").generateStudentArchive;

before(async () => {
  ({ generateStudentArchive } = await import("./student-archive"));
});

beforeEach(() => {
  appended.length = 0;
  storage = {};
  contents = null;
  for (const fn of [downloadMock, uploadMock, warnMock, errorMock]) fn.mock.resetCalls();
});

function file(id: string, category: string, filename = `${id}.pdf`) {
  return { id, filename, storageKey: `key-${id}`, category, mimeType: "application/pdf" };
}

function form(fileId: string, signatureFileId: string | null = null) {
  return {
    formId: "attendance-contract",
    fileId,
    signatureFileId,
    status: "approved",
    createdAt: new Date("2026-09-01T00:00:00.000Z"),
    reviewedAt: null,
    reviewedBy: null,
  };
}

function setStudent(options: {
  files?: Array<ReturnType<typeof file>>;
  formSubmissions?: Array<ReturnType<typeof form>>;
  portfolioItems?: Array<{ fileId: string }>;
}) {
  student = {
    id: "stu-1",
    studentId: "VQ-0001",
    displayName: "Test Student",
    formSubmissions: options.formSubmissions ?? [],
    files: options.files ?? [],
    certifications: [],
    portfolioItems: options.portfolioItems ?? [],
    resumeData: null,
    workProfile: null,
    connections: [],
  };
}

function manifest() {
  const entry = appended.find((a) => a.name === "manifest.json");
  assert.ok(entry, "the archive has no manifest.json");
  return JSON.parse(String(entry.content)) as {
    fileCount: number;
    entries: Array<{ path: string; type: string }>;
    missing: Array<Record<string, unknown>>;
  };
}

const paths = () => manifest().entries.map((e) => e.path);

describe("generateStudentArchive puts every upload in", () => {
  it("adds uploads of every category, not only resume and general", async () => {
    const categories = [
      "general",
      "resume",
      "chat",
      "resume-generated",
      "vision-board",
      "certification",
      "portfolio",
      "orientation",
      "signature",
      "connect_packet",
      "a-category-added-later",
    ];
    setStudent({ files: categories.map((category) => file(category, category)) });

    const result = await generateStudentArchive("stu-1", "tch-1");

    assert.deepEqual(
      manifest().entries,
      categories.map((category) => ({ type: category, path: `files/${category}.pdf` })),
    );
    assert.equal(result.fileCount, categories.length);
    assert.equal(result.missingFileCount, 0);
  });

  it("puts a file that a form or portfolio item points at in that folder only", async () => {
    setStudent({
      files: [file("f-form", "orientation"), file("f-old-form", "orientation"), file("f-work", "general")],
      formSubmissions: [form("f-form")],
      portfolioItems: [{ fileId: "f-work" }],
    });

    await generateStudentArchive("stu-1", "tch-1");

    // The form was sent in twice. The first copy is no longer the form's file,
    // but it is still the student's.
    assert.deepEqual(paths(), ["forms/f-form.pdf", "portfolio/f-work.pdf", "files/f-old-form.pdf"]);
  });
});

describe("generateStudentArchive says which files are missing", () => {
  it("has an empty list and logs no warning when every file is in", async () => {
    setStudent({ files: [file("f1", "general")] });

    await generateStudentArchive("stu-1", "tch-1");

    assert.deepEqual(manifest().missing, []);
    assert.equal(warnMock.mock.callCount(), 0);
    assert.equal(errorMock.mock.callCount(), 0);
  });

  it("lists a file that is not in storage, one that cannot be read and one with no record", async () => {
    storage = { "key-f-sig": "absent", "key-f-chat": "fails" };
    setStudent({
      files: [file("f-sig", "signature"), file("f-chat", "chat"), file("f-ok", "general")],
      formSubmissions: [form("f-deleted", "f-sig")],
    });

    const result = await generateStudentArchive("stu-1", "tch-1");

    const [noRecord, notInStorage, unreadable, ...rest] = manifest().missing;
    assert.deepEqual(rest, []);
    assert.equal(noRecord.fileId, "f-deleted");
    assert.equal(noRecord.filename, null);
    assert.equal(noRecord.type, "form_submission");
    assert.equal(noRecord.reason, "no_file_record");
    assert.ok(noRecord.formTitle, "the reader needs to know which form it was");
    assert.equal(notInStorage.fileId, "f-sig");
    assert.equal(notInStorage.filename, "f-sig.pdf");
    assert.equal(notInStorage.type, "signature");
    assert.equal(notInStorage.reason, "not_in_storage");
    assert.deepEqual(unreadable, {
      type: "chat",
      fileId: "f-chat",
      filename: "f-chat.pdf",
      reason: "could_not_read",
    });

    assert.deepEqual(paths(), ["files/f-ok.pdf"]);
    assert.equal(result.fileCount, 1);
    assert.equal(result.missingFileCount, 3);
  });

  it("logs an upload it could not read, and a count, with no student id or file name", async () => {
    storage = { "key-f1": "fails", "key-f2": "absent" };
    setStudent({ files: [file("f1", "general", "Private Letter.pdf"), file("f2", "chat", "Private Photo.png")] });

    await generateStudentArchive("stu-1", "tch-1");

    assert.equal(errorMock.mock.callCount(), 1);
    assert.equal(errorMock.mock.calls[0].arguments[1].fileId, "f1");
    assert.equal(warnMock.mock.callCount(), 1);
    assert.deepEqual(warnMock.mock.calls[0].arguments[1], {
      student: studentLogKey("stu-1"),
      missingFiles: 2,
      couldNotRead: 1,
    });
    const lines = JSON.stringify([...errorMock.mock.calls, ...warnMock.mock.calls].map((c) => c.arguments));
    assert.ok(!lines.includes("stu-1"), lines);
    assert.ok(!lines.includes("Private"), lines);
  });

  it("counts a file once, and not at all when a second try got it", async () => {
    storage = { "key-f-gone": "absent", "key-f-late": "fails-once" };
    setStudent({
      files: [file("f-gone", "general"), file("f-late", "general")],
      formSubmissions: [form("f-gone"), form("f-late")],
      portfolioItems: [{ fileId: "f-gone" }, { fileId: "f-late" }],
    });

    const result = await generateStudentArchive("stu-1", "tch-1");

    assert.deepEqual(manifest().missing.map((m) => m.fileId), ["f-gone"]);
    assert.deepEqual(paths(), ["portfolio/f-late.pdf"]);
    assert.equal(result.missingFileCount, 1);
  });

  it("lists the cleaned file name, as the entries do", async () => {
    storage = { "key-f1": "absent" };
    setStudent({ files: [file("f1", "general", "../../etc/cron.d/x")] });

    await generateStudentArchive("stu-1", "tch-1");

    assert.equal(manifest().missing[0].filename, "x");
  });
});

describe("generateStudentArchive with failOnUnreadableFile", () => {
  it("stores no archive when a file could not be read", async () => {
    storage = { "key-f1": "fails" };
    setStudent({ files: [file("f1", "chat"), file("f2", "general")] });

    await assert.rejects(
      generateStudentArchive("stu-1", "tch-1", { failOnUnreadableFile: true }),
      /could not be read/u,
    );
    assert.equal(uploadMock.mock.callCount(), 0);
  });

  it("still makes the archive when a file is gone for good, because a retry cannot bring it back", async () => {
    storage = { "key-f1": "absent" };
    setStudent({ files: [file("f1", "chat")], formSubmissions: [form("f-deleted")] });

    const result = await generateStudentArchive("stu-1", "tch-1", { failOnUnreadableFile: true });

    assert.equal(uploadMock.mock.callCount(), 1);
    assert.equal(result.missingFileCount, 2);
  });
});

// The ZIP is built in memory and the server has 512 MB for everything, so one
// student's files must not be able to stop the app for everyone.
describe("generateStudentArchive with more files than the server can hold", () => {
  const TEN_MB = 10 * 1024 * 1024;

  it("stops at the file that goes over 50 MB and stores nothing", async () => {
    contents = Buffer.alloc(TEN_MB);
    setStudent({ files: Array.from({ length: 8 }, (_, n) => file(`f${n}`, "chat")) });

    await assert.rejects(generateStudentArchive("stu-1", "tch-1"), ArchiveTooLargeError);

    assert.equal(downloadMock.mock.callCount(), 6, "the files after the limit must not be downloaded");
    assert.equal(uploadMock.mock.callCount(), 0);
  });

  it("counts a file each time it goes in, because each copy takes up room", async () => {
    contents = Buffer.alloc(TEN_MB);
    setStudent({ files: [file("f1", "portfolio")], portfolioItems: Array.from({ length: 6 }, () => ({ fileId: "f1" })) });

    await assert.rejects(generateStudentArchive("stu-1", "tch-1"), ArchiveTooLargeError);
  });

  it("makes the archive at exactly 50 MB", async () => {
    contents = Buffer.alloc(TEN_MB);
    setStudent({ files: Array.from({ length: 5 }, (_, n) => file(`f${n}`, "chat")) });

    assert.equal((await generateStudentArchive("stu-1", "tch-1")).fileCount, 5);
  });
});
