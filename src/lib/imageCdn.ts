/**
 * Resize remote images through the Netlify Image CDN
 * (https://docs.netlify.com/build/image-cdn/overview/).
 *
 * The Bluesky CDN only serves fixed presets (feed_thumbnail is up to ~1000px,
 * feed_fullsize up to 2000px), so tiles of 48-200px downloaded 5-20x the
 * pixels they show. `/.netlify/images` fetches the source once, resizes it at
 * the edge and serves WebP/AVIF by content negotiation (no `fm` needed).
 *
 * Only hosts in ROUTED_HOSTS are rewritten. Each one must also be listed in
 * `[images] remote_images` in netlify.toml, or Netlify rejects the request.
 * Every other URL passes through untouched.
 *
 * The endpoint exists only on Netlify, so the rewrite is switched on at build
 * time: `__NETLIFY_IMAGE_CDN__` is defined in astro.config.mjs from the
 * `NETLIFY` env var, which Netlify sets on every build (production, deploy
 * previews, branch deploys). Local dev, local builds, CI and tests get the
 * original URL. The constant is inlined into the server bundle too, so the
 * on-demand routes (/api/activity-feed, the /now island) follow the build.
 */

/** Hosts routed through the CDN. Keep in sync with netlify.toml [images]. */
export const ROUTED_HOSTS = ["cdn.bsky.app"] as const;

export interface ImageCdnOptions {
  /** Output width in px. */
  w?: number;
  /** Output height in px. */
  h?: number;
  /** `cover` needs both w and h. Netlify's default is `contain`. */
  fit?: "contain" | "cover" | "fill";
  /** Crop anchor for `fit: "cover"`. Netlify's default is `center`. */
  position?: "top" | "bottom" | "left" | "right" | "center";
  /** Omit to let Netlify pick WebP/AVIF from the Accept header. */
  fm?: "avif" | "jpg" | "png" | "webp" | "gif";
  /** Quality 1-100, Netlify's default is 75. */
  q?: number;
}

export const IMAGE_CDN_ENABLED: boolean =
  typeof __NETLIFY_IMAGE_CDN__ !== "undefined" && __NETLIFY_IMAGE_CDN__;

function isRouted(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      (ROUTED_HOSTS as readonly string[]).includes(u.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * `/.netlify/images?url=<encoded>&w=..&h=..&fit=..` for a routed remote image,
 * or the URL unchanged (not routed, not on Netlify, or empty).
 */
export function netlifyImage(
  url: string,
  opts?: ImageCdnOptions,
  enabled?: boolean,
): string;
export function netlifyImage(
  url: string | undefined,
  opts?: ImageCdnOptions,
  enabled?: boolean,
): string | undefined;
export function netlifyImage(
  url: string | undefined,
  opts: ImageCdnOptions = {},
  enabled: boolean = IMAGE_CDN_ENABLED,
): string | undefined {
  if (!url || !enabled || !isRouted(url)) return url;
  const params = new URLSearchParams({ url });
  for (const key of ["w", "h", "fit", "position", "fm", "q"] as const) {
    const value = opts[key];
    if (value === undefined) continue;
    params.set(
      key,
      typeof value === "number" ? String(Math.round(value)) : value,
    );
  }
  return `/.netlify/images?${params}`;
}
