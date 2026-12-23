import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { studentLogKey } from "@/lib/log-keys";
import { mockRequest, mockStudentSession } from "@/lib/test-helpers";

/**
 * The persisted `filename` must not be a path.
 *
 * `File.name` reaches the route verbatim through `req.formData()`, and the
 * column is read back later by code that treats it as a name — most sharply by
 * the retention archive, which turns it into a ZIP entry path. The archive
 * boundary sanitizes authoritatively; this is the defense-in-depth layer that
 * stops new rows carrying a path in the first place.
 */

const student = mockStudentSession();

const mockFileUploadCreate =
  mock.fn<(args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>>();

const FILE_ID = "cjld2cjxh0000qzrmn831i7rn";
const mockFileDelete = mock.fn(async () => ({}));
const mockError = mock.fn<(message: string, context?: Record<string, unknown>) => void>();

mock.module("@/lib/auth", {
  namedExports: {
    getSession: async () => student,
  },
});

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      fileUpload: {
        create: mockFileUploadCreate,
        findMany: async () => [],
        findFirst: async () => ({ id: FILE_ID, storageKey: `${student.id}/uuid.pdf` }),
        delete: mockFileDelete,
      },
    },
  },
});

mock.module("@/lib/storage", {
  namedExports: {
    generateStorageKey: (studentId: string) => `${studentId}/uuid.pdf`,
    uploadFile: async () => undefined,
    deleteFile: async () => {
      throw new Error("storage is down");
    },
    validateFile: () => null,
  },
});

mock.module("@/lib/logger", {
  namedExports: {
    logger: {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: mockError,
    },
  },
});

let route: typeof import("./route");

before(async () => {
  route = await import("./route");
});

function uploadRequest(filename: string) {
  const form = new FormData();
  form.set("file", new File(["%PDF-1.7\n"], filename, { type: "application/pdf" }));
  return new Request("http://localhost:3000/api/files", { method: "POST", body: form });
}

describe("POST /api/files — persisted filename", () => {
  beforeEach(() => {
    mockFileUploadCreate.mock.resetCalls();
    mockFileUploadCreate.mock.mockImplementation(async (args) => ({ id: "f1", ...args.data }));
  });

  it("stores the basename of a traversal filename, not the path", async () => {
    const res = await route.POST(uploadRequest("../../../../home/staff/.bashrc") as never);

    assert.equal(res.status, 200);
    const stored = mockFileUploadCreate.mock.calls[0].arguments[0].data.filename;
    assert.equal(stored, "bashrc");
  });

  it("leaves an ordinary filename readable", async () => {
    const res = await route.POST(uploadRequest("Resume 2026 (final).pdf") as never);

    assert.equal(res.status, 200);
    assert.equal(
      mockFileUploadCreate.mock.calls[0].arguments[0].data.filename,
      "Resume 2026 (final).pdf",
    );
  });
});

describe("DELETE /api/files when storage refuses", () => {
  it("keeps the file's row and logs which file, without the student id", async () => {
    const res = await route.DELETE(mockRequest("/api/files", { method: "DELETE", body: { id: FILE_ID } }) as never);

    assert.equal(res.status, 500);
    assert.equal(mockFileDelete.mock.callCount(), 0);
    assert.equal(mockError.mock.callCount(), 1);
    const line = mockError.mock.calls[0].arguments;
    assert.equal(line[1]?.fileId, FILE_ID);
    assert.equal(line[1]?.student, studentLogKey(student.id));
    assert.ok(!JSON.stringify(line).includes(student.id), JSON.stringify(line));
  });
});
