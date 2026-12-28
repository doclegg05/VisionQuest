import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import { chatSendSchema } from "@/lib/schemas";
import { createHookTable, elementsIn, fire, stubServer } from "../hook-table.test-support";

/**
 * The server refuses a message with more than three files, so a fourth one
 * failed the whole message, words and all. The box now stops at three.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("framer-motion", { exports: { motion: { button: "button" }, useReducedMotion: () => true } });
mock.module("@/components/demo/DemoAccountContext", { exports: { useDemoAccount: () => false } });

let ChatInput: typeof import("./ChatInput").default;
let sent: Array<string[] | undefined>;
let pickerOpened: number;

before(async () => {
  ({ default: ChatInput } = await import("./ChatInput"));
});
beforeEach(() => {
  table.reset();
  sent = [];
  pickerOpened = 0;
  Object.assign(globalThis, { requestAnimationFrame: () => 0 });
  let uploaded = 0;
  mock.method(globalThis, "fetch", stubServer(({ url }) =>
    url === "/api/chat/upload"
      ? { status: 200, body: { data: { fileUploadId: `file-${++uploaded}`, filename: `form-${uploaded}.pdf` } } }
      : { status: 404 },
  ).fetch);
});
afterEach(() => {
  mock.restoreAll();
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
});

const parts = () => elementsIn(table.render(() => ChatInput({ compact: true, onSend: (_text, files) => { sent.push(files); } })));
const labelled = (label: string, type: string) => parts().find((el) => el.type === type && el.props["aria-label"] === label);
/** The line above the box, which a screen reader reads out when it changes. */
const news = () => parts().find((el) => el.props.role === "status")?.props.children;
const problem = () => parts().find((el) => typeof el.type === "function" && el.type.name === "UploadError")?.props.message;

async function pressUpload(): Promise<void> {
  const picker = labelled("Upload file", "input")?.props.ref as { current: unknown };
  picker.current = { click: () => { pickerOpened += 1; } };
  await fire(labelled("Upload file", "button"), "onClick");
}
async function attach(count: number): Promise<void> {
  for (let n = 0; n < count; n++) {
    const file = new File(["x"], "form.pdf", { type: "application/pdf" });
    await fire(labelled("Upload file", "input"), "onChange", { target: { files: [file], value: "form.pdf" } });
  }
}

const TOO_MANY = "You can send 3 files in one message. Send these first, or remove one.";
const remove = (number: number, detail = 0) =>
  fire(labelled(`Remove attachment form-${number}.pdf`, "button"), "onClick", { detail });

describe("files attached in the chat box", () => {
  it("returns keyboard focus to the compact draft without opening the keyboard on a pointer tap", async () => {
    let focuses = 0;
    const box = labelled("Message to Sage", "textarea")?.props.ref as { current: unknown };
    box.current = { focus: () => { focuses += 1; } };
    await attach(2);
    await remove(1, 1);
    assert.equal(focuses, 0);
    await remove(2);
    assert.equal(focuses, 1);
    assert.deepEqual(sent, []);
  });

  it("stop at three, and it says what to do", async () => {
    await attach(2);
    await pressUpload();
    assert.deepEqual([pickerOpened, problem()], [1, undefined], "a third is fine");

    await attach(1);
    await pressUpload();
    assert.deepEqual([pickerOpened, problem()], [1, TOO_MANY]);
  });

  it("can be added again after one is removed", async () => {
    await attach(3);
    await pressUpload();
    await remove(2);
    assert.equal(problem(), undefined);
    await pressUpload();
    assert.equal(pickerOpened, 1);
  });

  it("are not called attached after they are removed", async () => {
    await attach(2);
    assert.equal(news(), "form-2.pdf is attached. Send your message and Sage will see it.");
    await remove(2);
    assert.equal(news(), "form-2.pdf was removed.");
    await remove(1);
    assert.equal(news(), "form-1.pdf was removed.");
  });

  it("keep the upload line when another file is removed during an upload", async () => {
    await attach(1);
    let finish = (_answer: Response) => {};
    mock.method(globalThis, "fetch", () => new Promise<Response>((resolve) => { finish = resolve; }));
    const file = new File(["x"], "slow.pdf", { type: "application/pdf" });
    const upload = labelled("Upload file", "input")?.props.onChange as (event: object) => Promise<void>;
    const uploading = upload({ target: { files: [file], value: "slow.pdf" } });
    await remove(1);
    assert.equal(news(), "Uploading slow.pdf...");
    finish(Response.json({ data: { fileUploadId: "file-9", filename: "slow.pdf" } }));
    await uploading;
    assert.equal(news(), "slow.pdf is attached. Send your message and Sage will see it.");
  });

  it("go with the message, which the server takes, and leave the box empty", async () => {
    await attach(3);
    await pressUpload();
    await fire(labelled("Send message", "button"), "onClick");
    assert.deepEqual(sent, [["file-1", "file-2", "file-3"]]);
    assert.equal(problem(), undefined);
    assert.equal(labelled("Remove attachment form-1.pdf", "button"), undefined);
  });

  it("have the same limit on the server", () => {
    const message = (count: number) =>
      chatSendSchema.safeParse({ message: "Hi", attachmentIds: Array.from({ length: count }, () => "cjld2cjxh0000qzrmn831i7rn") }).success;
    assert.deepEqual([message(3), message(4)], [true, false]);
  });
});
