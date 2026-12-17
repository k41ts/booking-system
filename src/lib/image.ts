/**
 * Photos come from Pexels' CDN, which resizes on the fly: ask for the width
 * the layout needs instead of the full-size original. Other URLs pass through.
 */
export function sized(url: string | undefined | null, width: number): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (u.hostname !== "images.pexels.com") return url;
    u.searchParams.set("auto", "compress");
    u.searchParams.set("cs", "tinysrgb");
    u.searchParams.set("w", String(width));
    return u.toString();
  } catch {
    return url;
  }
}

/** srcset for 1x/2x screens. */
export function srcSet(url: string | undefined | null, width: number): string | undefined {
  if (!url || !url.includes("images.pexels.com")) return undefined;
  return `${sized(url, width)} 1x, ${sized(url, width * 2)} 2x`;
}
