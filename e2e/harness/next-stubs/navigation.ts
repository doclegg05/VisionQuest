/** next/navigation for harness bundles: the path comes from the harness page's `path` query. */
export function usePathname(): string {
  return new URLSearchParams(window.location.search).get("path") ?? "/";
}

declare global {
  interface Window {
    /** Every router call a harness component made, in order: "refresh", "replace:/goals?saved=1". */
    __routerCalls?: string[];
  }
}

function record(call: string): void {
  window.__routerCalls = [...(window.__routerCalls ?? []), call];
}

export function useRouter(): { push: (href: string) => void; refresh: () => void; replace: (href: string) => void } {
  return {
    push: (href) => record(`push:${href}`),
    refresh: () => record("refresh"),
    replace: (href) => record(`replace:${href}`),
  };
}

/** The harness page's own query string, read-only, as the chat reads ?prompt= and ?stage=. */
export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}
