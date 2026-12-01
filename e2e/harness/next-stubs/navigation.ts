/** next/navigation for harness bundles: the path comes from the harness page's `path` query. */
export function usePathname(): string {
  return new URLSearchParams(window.location.search).get("path") ?? "/";
}

export function useRouter(): { push: (href: string) => void; refresh: () => void; replace: (href: string) => void } {
  return { push: () => {}, refresh: () => {}, replace: () => {} };
}
