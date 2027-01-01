/**
 * Utility functions for press-related content formatting and handling
 */

const FALLBACK_ICON = "/assets/document-icon.svg";

// Favicons downloaded once by scripts/fetch-press-favicons.mjs, keyed by
// hostname. Served from this site, so /appearances makes no request to a
// third-party favicon service. Astro imports them as image metadata; plain
// Vite (unit tests) as a URL string.
const favicons: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string | { src: string }>("../assets/favicons/*.png", {
      eager: true,
      import: "default",
    }),
  ).map(([path, mod]) => [
    path.slice(path.lastIndexOf("/") + 1, -".png".length),
    typeof mod === "string" ? mod : mod.src,
  ]),
);

/**
 * Local favicon for a website URL, or the document icon when none is stored
 * (or the URL isn't http(s)).
 * @param url - Website URL to get favicon for
 * @returns URL to the website's favicon or fallback icon
 */
export function getFaviconUrl(url: string): string {
  try {
    if (!url) return FALLBACK_ICON;
    const { protocol, hostname } = new URL(url);
    if (!["http:", "https:"].includes(protocol)) return FALLBACK_ICON;
    return favicons[hostname] ?? FALLBACK_ICON;
  } catch {
    return FALLBACK_ICON;
  }
}
