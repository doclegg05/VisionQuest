import assert from "node:assert/strict";
import { it, mock } from "node:test";

/**
 * The other archive tests stand in for the ZIP library. This one uses the real
 * one, because the archive once waited for a "finish" event that had already
 * been sent: every other test passed and no archive was ever made.
 */

mock.module("./db", {
  namedExports: {
    prisma: {
      student: {
        findUnique: async () => ({
          id: "stu-1",
          studentId: "VQ-0001",
          displayName: "Test Student",
          formSubmissions: [],
          files: [{ id: "f1", filename: "Photo.png", storageKey: "k1", category: "chat" }],
          certifications: [],
          portfolioItems: [],
          resumeData: null,
          workProfile: null,
          connections: [],
        }),
      },
    },
  },
});

const stored: Buffer[] = [];
mock.module("./storage", {
  namedExports: {
    downloadFile: async () => ({ buffer: Buffer.from("picture"), mimeType: "image/png" }),
    uploadFile: async (_key: string, buffer: Buffer) => {
      stored.push(buffer);
    },
  },
});

it("generateStudentArchive finishes with the real ZIP library and stores a whole ZIP", async () => {
  const { generateStudentArchive } = await import("./student-archive");

  let timer: NodeJS.Timeout | undefined;
  const tooLong = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("the archive never finished")), 5_000);
  });
  const result = await Promise.race([generateStudentArchive("stu-1", "tch-1"), tooLong]);
  clearTimeout(timer);

  assert.equal(result.fileCount, 1);
  assert.equal(stored.length, 1);
  const zip = stored[0];
  // The end-of-directory record closes a ZIP and counts its entries. A ZIP cut
  // short has none, and most programs refuse to open it.
  const end = zip.lastIndexOf(Buffer.from("PK\u0005\u0006", "latin1"));
  assert.ok(end > 0, "the ZIP has no end record");
  assert.equal(zip.readUInt16LE(end + 10), 2);
  for (const name of ["files/Photo.png", "manifest.json"]) {
    assert.ok(zip.includes(name), `the ZIP has no ${name}`);
  }
});
