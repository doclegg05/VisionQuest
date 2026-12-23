import * as React from "react";
import type { ReactElement, ReactNode } from "react";
import { renderToString } from "react-dom/server";

/**
 * Drives one client component in a test with no DOM library installed.
 *
 * react-dom/server cannot run effects or handlers, so this swaps React's hooks
 * for a small table: call the component as a function, run its mount effects,
 * fire a handler found in what it returned, call it again, then server-render.
 *
 * State updates wait until the next render, as they may in React. A handler
 * that reads a value set inside a state updater gets the old value here too,
 * which is how the vision board once saved every resized pin at posX 0.
 *
 * Use: `mock.module("react", { exports: table.react })` before importing the
 * component. Child components are not called by `render`; `html` renders them
 * with their first state.
 */
export function createHookTable() {
  let slots: unknown[] = [];
  let updates: Array<{ index: number; next: unknown }> = [];
  let effects: Array<() => unknown> = [];
  let cursor = 0;
  let inChildren = false;

  const real = Object.fromEntries(Object.entries(React).filter(([key]) => key !== "default"));

  function slot(initial: () => unknown): number {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial();
    return index;
  }

  const react = {
    ...real,
    useState(initial: unknown) {
      const first = () => (typeof initial === "function" ? initial() : initial);
      if (inChildren) return [first(), () => {}];
      const index = slot(first);
      return [slots[index], (next: unknown) => { updates.push({ index, next }); }];
    },
    useRef(initial: unknown) {
      return inChildren ? { current: initial } : slots[slot(() => ({ current: initial }))];
    },
    useCallback: (callback: unknown) => callback,
    useMemo: (compute: () => unknown) => compute(),
    useEffect(effect: () => unknown) {
      if (!inChildren) effects.push(effect);
    },
    useId: () => "test-id",
    useImperativeHandle: () => {},
    useSyncExternalStore: (_subscribe: unknown, current: () => unknown) => current(),
  };

  function render(component: () => ReactNode): ReactNode {
    for (const { index, next } of updates.splice(0)) {
      slots[index] = typeof next === "function" ? next(slots[index]) : next;
    }
    cursor = 0;
    effects = [];
    return component();
  }

  return {
    react,
    render,
    /** Forgets everything, for the next test or the next component. */
    reset() {
      slots = [];
      updates = [];
      effects = [];
    },
    /** First render plus its effects, once their requests have answered. */
    async mount(component: () => ReactNode): Promise<void> {
      render(component);
      for (const effect of effects.splice(0)) effect();
      await settle();
    },
    html(component: () => ReactNode): string {
      const tree = render(component);
      inChildren = true;
      try {
        return renderToString(tree);
      } finally {
        inChildren = false;
      }
    },
  };
}

/** Lets stubbed requests and what follows them finish. */
export async function settle(): Promise<void> {
  for (let tick = 0; tick < 8; tick++) await new Promise((resolve) => setImmediate(resolve));
}

type AnyProps = Record<string, unknown> & { children?: ReactNode };
type AnyElement = ReactElement<AnyProps>;

/** Every element in a returned tree, without calling child components. */
export function elementsIn(node: ReactNode): AnyElement[] {
  if (Array.isArray(node)) return node.flatMap((child: ReactNode) => elementsIn(child));
  if (!React.isValidElement<AnyProps>(node)) return [];
  return [node, ...elementsIn(node.props.children)];
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((child: ReactNode) => textOf(child)).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return React.isValidElement<AnyProps>(node) ? textOf(node.props.children) : "";
}

/** Calls a prop that is a handler, then waits for its requests. */
export async function fire(element: AnyElement | undefined, prop: string, ...args: unknown[]): Promise<void> {
  const handler = element?.props[prop];
  if (typeof handler !== "function") throw new Error(`No ${prop} handler on the element the test looked for`);
  await handler(...args);
  await settle();
}

/** The last button with this text, so a dialog or form button wins over the one that opened it. */
export function buttonIn(node: ReactNode, text: string): AnyElement | undefined {
  return elementsIn(node).filter((el) => el.type === "button" && textOf(el.props.children).trim() === text).at(-1);
}

/** The text of each role="alert" in server-rendered HTML. */
export function alertsIn(html: string): string[] {
  return [...html.matchAll(/<(\w+)\b[^>]*role="alert"[^>]*>([\s\S]*?)<\/\1>/g)].map((match) =>
    match[2].replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').trim(),
  );
}

export interface SentRequest {
  method: string;
  url: string;
  body: unknown;
}

/** What the stubbed server answers: a status and JSON body, or "down" for no answer at all. */
export type Answer = { status: number; body?: unknown } | "down";

/** The answer `withErrorHandler` gives for an error it did not expect. */
export const SERVER_ERROR: Answer = { status: 500, body: { error: "Internal server error", code: "INTERNAL_ERROR" } };

/** A `fetch` that answers from `server`, now or when its promise settles, and keeps what was sent. */
export function stubServer(server: (request: SentRequest) => Answer | Promise<Answer>): { fetch: typeof fetch; sent: SentRequest[] } {
  const sent: SentRequest[] = [];
  return {
    sent,
    fetch: async (input, init) => {
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
      const request = { method: init?.method ?? "GET", url: String(input), body };
      sent.push(request);
      const answer = await server(request);
      if (answer === "down") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status });
    },
  };
}

/** The part of a page that offers to load again, from the tree a component returned. */
export function retryIn(node: ReactNode): AnyElement | undefined {
  return elementsIn(node).find((el) => typeof el.props.onRetry === "function");
}

/**
 * A child component found in a returned tree, with the props it was given.
 * `render` does not call children, so call `reset` and mount this to test one.
 */
export function childIn(node: ReactNode, name: string): () => ReactNode {
  for (const { type, props } of elementsIn(node)) {
    if (typeof type !== "function" || type.name !== name) continue;
    const component = type as (props: AnyProps) => ReactNode;
    return () => component(props);
  }
  throw new Error(`No ${name} in the tree the test looked in`);
}
