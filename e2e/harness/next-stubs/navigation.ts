/** next/navigation for harness bundles: the path comes from the harness page's `path` query. */
export function usePathname(): string {
  return new URLSearchParams(window.location.search).get("path") ?? "/";
}

export function useRouter(): { push: (href: string) => void; refresh: () => void; replace: (href: string) => void } {
  return { push: () => {}, refresh: () => {}, replace: () => {} };
}

/** The harness page's own query string, read-only, as the chat reads ?prompt= and ?stage=. */
export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}
