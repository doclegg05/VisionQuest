import type { AnchorHTMLAttributes, ReactNode } from "react";

/** next/link for harness bundles: a plain anchor, so no app router is needed. */
export default function Link({
  href,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: ReactNode; prefetch?: boolean }) {
  const { prefetch: _prefetch, ...anchorProps } = rest as typeof rest & { prefetch?: boolean };
  return (
    <a href={href} {...anchorProps}>
      {children}
    </a>
  );
}
