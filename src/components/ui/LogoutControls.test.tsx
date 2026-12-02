import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";

import {
  LOGOUT_ERROR_MESSAGE,
  LOGOUT_TIMEOUT_MS,
  dismissLogoutFailure,
  failureAfterRoute,
  logoutNoticeFor,
  requestLogout,
  runLogout,
  type LogoutFailure,
} from "./logout";
import { LogoutButton, LogoutErrorNotice, SignedInAs } from "./LogoutControls";

/**
 * Log out on a shared classroom computer must say what happened. A second tap must not send a
 * second request, a failed request must say so where the person tapped (inside the More sheet
 * or the profile menu, not under them), and nothing may leave the button stuck.
 */

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function harness(request: () => Promise<Response>, onSignedOut: () => void = () => {}) {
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
      onSignedOut();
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
    answer.resolve(new Response(null, { status: 200 }));
    assert.equal(await run, "signed-out");
    assert.equal(calls.signedOut, 1);
    assert.deepEqual(calls.errors, [null]);
  });

  it("ignores a second tap while the first request is running", async () => {
    const answer = deferred<Response>();
    const { calls, deps } = harness(() => answer.promise);
    const first = runLogout(deps);
    assert.equal(await runLogout(deps), "skipped");
    answer.resolve(new Response(null, { status: 200 }));
    await first;
    assert.equal(calls.requests, 1, "only one request is sent");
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
  });

  it("never leaves the button stuck when leaving the page throws after a sign-out", async () => {
    const { calls, deps } = harness(
      async () => new Response(null, { status: 200 }),
      () => {
        throw new Error("router unavailable");
      },
    );
    assert.equal(await runLogout(deps), "navigation-failed", "the promise resolves; nothing rejects unhandled");
    assert.equal(deps.inFlight.current, false);
    assert.equal(calls.pending.at(-1), false);
    assert.notEqual(calls.errors.at(-1), LOGOUT_ERROR_MESSAGE, "the session did end, so no false failure");
  });
});

describe("logoutNoticeFor", () => {
  const failure: LogoutFailure = { message: LOGOUT_ERROR_MESSAGE, path: "/goals", place: "sheet" };

  it("shows the failure where the tap happened, inside the More sheet", () => {
    assert.equal(logoutNoticeFor(failure, "sheet", "/goals"), LOGOUT_ERROR_MESSAGE);
    assert.equal(logoutNoticeFor(failure, "page", "/goals"), null, "not under the sheet's overlay");
    assert.equal(logoutNoticeFor(failure, "menu", "/goals"), null);
  });

  it("clears the failure once the route changes", () => {
    assert.equal(logoutNoticeFor(failure, "sheet", "/learning"), null);
  });

  it("shows nothing without a failure", () => {
    assert.equal(logoutNoticeFor(null, "page", "/goals"), null);
  });
});

describe("failureAfterRoute", () => {
  const failure: LogoutFailure = { message: LOGOUT_ERROR_MESSAGE, path: "/goals", place: "sheet" };

  it("drops a failure for good once the route changes, so it does not come back", () => {
    const away = failureAfterRoute({ failure, path: "/goals" }, "/learning");
    const back = failureAfterRoute(away, "/goals");
    assert.equal(away.failure, null, "cleared, not only hidden");
    assert.equal(logoutNoticeFor(back.failure, "sheet", "/goals"), null, "returning to the page shows nothing");
  });

  it("keeps the failure while the route stays the same", () => {
    const same = failureAfterRoute({ failure, path: "/goals" }, "/goals");
    assert.equal(same.failure, failure);
  });
});

describe("requestLogout", () => {
  it("waits 10 seconds by default", () => {
    assert.equal(LOGOUT_TIMEOUT_MS, 10_000);
  });

  it("sends the same request as before, with a signal that can end it", async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    await requestLogout(async (url, init) => {
      seen.push({ url: String(url), init });
      return new Response(null, { status: 200 });
    });
    assert.equal(seen[0].url, "/api/auth/session");
    assert.equal(seen[0].init?.method, "DELETE");
    assert.ok(seen[0].init?.signal instanceof AbortSignal);
  });

  it("gives up on a hung request, so Logging out… does not stay up", { timeout: 2000 }, async () => {
    // AbortSignal.timeout's timer is unref'd; hold a ref'd one so the test waits for it.
    const keepAlive = setTimeout(() => {}, 2000);
    try {
      const hangingFetch = (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        });
      const { calls, deps } = harness(() => requestLogout(hangingFetch, 20));
      assert.equal(await runLogout(deps), "failed");
      assert.equal(calls.errors.at(-1), LOGOUT_ERROR_MESSAGE);
      assert.equal(calls.pending.at(-1), false);
      assert.equal(deps.inFlight.current, false);
    } finally {
      clearTimeout(keepAlive);
    }
  });
});

describe("dismissLogoutFailure", () => {
  it("clears the failure, then puts focus back on the Log out button that was tapped", () => {
    const order: string[] = [];
    dismissLogoutFailure(() => order.push("clear"), { focus: () => order.push("focus") });
    assert.deepEqual(order, ["clear", "focus"]);
  });

  it("still clears when no button was recorded", () => {
    const order: string[] = [];
    dismissLogoutFailure(() => order.push("clear"), null);
    assert.deepEqual(order, ["clear"]);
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
    assert.equal(renderToString(<LogoutErrorNotice message={null} onDismiss={() => {}} />), "");
  });

  it("announces the failure and offers a 44px Dismiss button", () => {
    const html = renderToString(<LogoutErrorNotice message={LOGOUT_ERROR_MESSAGE} onDismiss={() => {}} />);
    assert.match(html, /role="alert"/);
    assert.ok(html.includes("We couldn&#x27;t log you out. Please try again."), html);
    const dismiss = html.match(/<button[^>]*>Dismiss<\/button>/)?.[0];
    assert.ok(dismiss, "a Dismiss button");
    assert.match(dismiss, /min-h-11/);
    assert.match(dismiss, /min-w-11/);
  });

  it("is fixed to the page only when floating; inside a dialog it sits in place", () => {
    const floating = renderToString(<LogoutErrorNotice floating message={LOGOUT_ERROR_MESSAGE} onDismiss={() => {}} />);
    const inline = renderToString(<LogoutErrorNotice message={LOGOUT_ERROR_MESSAGE} onDismiss={() => {}} />);
    assert.match(floating, /class="fixed /);
    assert.doesNotMatch(inline, /fixed/);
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
