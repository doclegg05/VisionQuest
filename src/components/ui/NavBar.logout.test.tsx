import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";

import { LOGOUT_ERROR_MESSAGE, LogoutButton, LogoutErrorNotice, SignedInAs, runLogout } from "./NavBar";

/**
 * Log out on a shared classroom computer must say what happened. Before this, a second tap
 * sent a second request and a failed request left the student signed in with no message.
 */

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function harness(request: () => Promise<Response>) {
  const calls = { requests: 0, pending: [] as boolean[], errors: [] as Array<string | null>, signedOut: 0 };
  const deps = {
    inFlight: { current: false },
    request: () => {
      calls.requests += 1;
      return request();
    },
    setPending: (pending: boolean) => calls.pending.push(pending),
    setError: (message: string | null) => calls.errors.push(message),
    onSignedOut: () => {
      calls.signedOut += 1;
    },
  };
  return { calls, deps };
}

describe("runLogout", () => {
  it("marks the request in flight before it answers, then signs out", async () => {
    const answer = deferred<Response>();
    const { calls, deps } = harness(() => answer.promise);
    const run = runLogout(deps);
    assert.deepEqual(calls.pending, [true], "pending is set before the request answers");
    assert.equal(calls.signedOut, 0);
    answer.resolve(new Response(null, { status: 200 }));
    assert.equal(await run, "signed-out");
    assert.equal(calls.signedOut, 1);
    assert.deepEqual(calls.errors, [null]);
  });

  it("ignores a second tap while the first request is running", async () => {
    const answer = deferred<Response>();
    const { calls, deps } = harness(() => answer.promise);
    const first = runLogout(deps);
    const second = runLogout(deps);
    assert.equal(await second, "skipped");
    answer.resolve(new Response(null, { status: 200 }));
    await first;
    assert.equal(calls.requests, 1, "only one request is sent");
    assert.equal(calls.signedOut, 1);
  });

  it("shows the error and allows a retry when the server refuses", async () => {
    const { calls, deps } = harness(async () => new Response(null, { status: 500 }));
    assert.equal(await runLogout(deps), "failed");
    assert.equal(calls.signedOut, 0, "a failed log out never claims success");
    assert.equal(calls.errors.at(-1), LOGOUT_ERROR_MESSAGE);
    assert.equal(calls.pending.at(-1), false);
    assert.equal(deps.inFlight.current, false, "the guard is released so the person can try again");
  });

  it("shows the error when the request never reaches the server", async () => {
    const { calls, deps } = harness(async () => {
      throw new TypeError("Failed to fetch");
    });
    assert.equal(await runLogout(deps), "failed");
    assert.equal(calls.errors.at(-1), LOGOUT_ERROR_MESSAGE);
    assert.equal(calls.pending.at(-1), false);
  });
});

describe("LogoutButton", () => {
  it("reads Log out when idle", () => {
    const html = renderToString(<LogoutButton pending={false} onClick={() => {}} className="" />);
    assert.match(html, />Log out</);
    assert.doesNotMatch(html, /disabled/);
  });

  it("is disabled and reads Logging out… while the request runs", () => {
    const html = renderToString(<LogoutButton pending onClick={() => {}} className="" />);
    assert.match(html, /Logging out…/);
    assert.match(html, /disabled=""/);
  });
});

describe("LogoutErrorNotice", () => {
  it("renders nothing without an error", () => {
    assert.equal(renderToString(<LogoutErrorNotice message={null} />), "");
  });

  it("announces the failure to screen readers", () => {
    const html = renderToString(<LogoutErrorNotice message={LOGOUT_ERROR_MESSAGE} />);
    assert.match(html, /role="alert"/);
    assert.ok(html.includes("We couldn&#x27;t log you out. Please try again."), html);
  });
});

describe("SignedInAs", () => {
  it("names the person by first name", () => {
    assert.match(renderToString(<SignedInAs name="Maria-Guadalupe Hernandez-Castillo" />), /Signed in as <!-- -->Maria-Guadalupe/);
  });

  it("says nothing when there is no name", () => {
    assert.equal(renderToString(<SignedInAs name="   " />), "");
  });
});
