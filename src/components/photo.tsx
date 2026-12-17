import { sized, srcSet } from "@/lib/image";
import { cx } from "./ui";

/**
 * A photo that fills its box. Without a URL it shows a flat tile, so a
 * missing image never leaves a broken icon behind.
 */
export function Photo({
  src,
  width,
  alt = "",
  className,
  priority,
}: {
  src?: string | null;
  /** Rendered CSS width, to pick the download size. */
  width: number;
  alt?: string;
  className?: string;
  priority?: boolean;
}) {
  if (!src) return <div className={cx("bg-stone-200", className)} aria-hidden={alt ? undefined : true} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={sized(src, width)}
      srcSet={srcSet(src, width)}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={cx("bg-stone-200 object-cover", className)}
    />
  );
}
