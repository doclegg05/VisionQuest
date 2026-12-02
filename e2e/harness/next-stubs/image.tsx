import type { ImgHTMLAttributes } from "react";

/** next/image for harness bundles: a plain img with the same width, height and classes. */
export default function Image({
  priority: _priority,
  ...rest
}: ImgHTMLAttributes<HTMLImageElement> & { priority?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img {...rest} />;
}
