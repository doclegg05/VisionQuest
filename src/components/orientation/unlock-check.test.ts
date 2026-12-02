import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createUnlockCheck, dismissUnlockNote, nextUnlockNote, readSessionApproved, unlockAnnouncement, NO_UNLOCK_NOTE } from "./unlock-check";

function harness(answers: Array<boolean | Error>) {
  let refreshes = 0;
  const check = createUnlockCheck({
    readApproved: async () => {
      const next = answers.shift() ?? false;
      if (next instanceof Error) throw next;
      return next;
    },
    refresh: () => {
      refreshes += 1;
    },
  });
  return { check, refreshes: () => refreshes };
}

describe("FS10: the page frame opens when the student is approved", () => {
  it("refreshes on every focus read that finds the student approved, so an early refresh is not the last chance", async () => {
    const h = harness([false, true, true]);
    await h.check.check();
    assert.equal(h.refreshes(), 0);
    await h.check.check();
    await h.check.check();
    assert.equal(h.refreshes(), 2, "the watcher unmounts once the layout opens, so this cannot loop");
  });

  it("waits for the next focus when the read fails", async () => {
    const h = harness([new Error("offline"), true]);
    await h.check.check();
    assert.equal(h.refreshes(), 0);
    await h.check.check();
    assert.equal(h.refreshes(), 1);
  });

  it("refreshes once when the approval's notification arrives, ignoring others", () => {
    const h = harness([]);
    h.check.sawNotifications(["task", "nudge.goal"]);
    assert.equal(h.refreshes(), 0);
    h.check.sawNotifications(["orientation_approved", "task"]);
    h.check.sawNotifications(["orientation_approved"]);
    assert.equal(h.refreshes(), 1);
  });
});

describe("unlockAnnouncement", () => {
  it("announces the approval only when this page saw the student go from locked to open", () => {
    assert.equal(unlockAnnouncement(true, false), "Your instructor approved your orientation. The rest of VisionQuest is open.");
    assert.equal(unlockAnnouncement(true, true), null);
    assert.equal(unlockAnnouncement(false, false), null, "an approved student opening a page hears nothing");
  });
});

describe("the unlock note", () => {
  const SENTENCE = "Your instructor approved your orientation. The rest of VisionQuest is open.";

  it("shows the sentence when the student is approved while the page is open", () => {
    assert.deepEqual(nextUnlockNote(NO_UNLOCK_NOTE, true, false), { sentence: SENTENCE, visible: true });
  });

  it("hides the note after Dismiss, and keeps the live region's words unchanged so nothing is read again", () => {
    const shown = nextUnlockNote(NO_UNLOCK_NOTE, true, false);
    const dismissed = dismissUnlockNote(shown);
    assert.deepEqual(dismissed, { sentence: SENTENCE, visible: false });
    assert.notEqual(dismissed, shown, "a new object, not the old one changed");
    // A later render with the student still approved leaves it dismissed.
    assert.deepEqual(nextUnlockNote(dismissed, false, false), dismissed);
  });

  it("shows nothing to a student who was already approved when the page loaded", () => {
    assert.deepEqual(nextUnlockNote(NO_UNLOCK_NOTE, false, false), NO_UNLOCK_NOTE);
  });

  it("shows nothing while the student is still locked", () => {
    assert.deepEqual(nextUnlockNote(NO_UNLOCK_NOTE, true, true), NO_UNLOCK_NOTE);
  });
});

describe("readSessionApproved", () => {
  const answer = (status: number, body: unknown) => (async () => Response.json(body, { status })) as typeof fetch;

  it("is true only when the session says approved", async () => {
    assert.equal(await readSessionApproved(answer(200, { student: { orientationApproved: true } })), true);
    assert.equal(await readSessionApproved(answer(200, { student: { orientationApproved: false } })), false);
    assert.equal(await readSessionApproved(answer(200, { student: {} })), false);
    assert.equal(await readSessionApproved(answer(401, { error: "Unauthorized" })), false);
  });
});
