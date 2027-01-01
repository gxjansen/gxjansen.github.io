/**
 * Episode artwork thumbnails for /podcasts, made at build time.
 *
 * Feeds ship 1400-3000px artwork. Handing the remote URL to Astro's getImage
 * defers the download to asset generation, after the page has rendered, where
 * a failed fetch from the feed host fails the whole build and no try/catch in
 * the page can catch it. So the page downloads the artwork here instead (with
 * a timeout), shrinks it with sharp and inlines it as a small WebP data URI
 * (~2-5 kB each at 144px, twice the 72px display size). Any failure returns
 * undefined and that episode renders without art, as the template already
 * allows. Never throws.
 */
import sharp from "sharp";
import { createLimiter } from "./async";

/** Pixel size of the square thumbnail (2x the 4.5rem tile). */
export const ART_SIZE = 144;
const TIMEOUT_MS = 8000;
/** Skip anything bigger than this; real artwork is well under it. */
const MAX_BYTES = 15 * 1024 * 1024;
const CONCURRENCY = 6;

export interface PodcastArtOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  size?: number;
}

/** One artwork URL as a WebP data URI, or undefined on any failure. */
export async function podcastThumb(
  url: string,
  opts: PodcastArtOptions = {},
): Promise<string | undefined> {
  const size = opts.size ?? ART_SIZE;
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, {
      signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length")) > MAX_BYTES) {
      throw new Error("image too large");
    }
    const input = Buffer.from(await res.arrayBuffer());
    if (input.length > MAX_BYTES) throw new Error("image too large");
    const webp = await sharp(input)
      .resize(size, size, { fit: "cover" })
      .webp({ quality: 75 })
      .toBuffer();
    return `data:image/webp;base64,${webp.toString("base64")}`;
  } catch (error) {
    console.warn(
      `[podcasts] No artwork for ${url}:`,
      error instanceof Error ? error.message : error,
    );
    return undefined;
  }
}

/**
 * Thumbnails for a list of artwork URLs (undefined entries stay undefined),
 * in the same order. Each URL is fetched once, a few at a time.
 */
export async function podcastThumbs(
  urls: (string | undefined)[],
  opts: PodcastArtOptions = {},
): Promise<(string | undefined)[]> {
  const limit = createLimiter(CONCURRENCY);
  const byUrl = new Map<string, Promise<string | undefined>>();
  return Promise.all(
    urls.map((url) => {
      if (!url) return undefined;
      let thumb = byUrl.get(url);
      if (!thumb) {
        thumb = limit(() => podcastThumb(url, opts));
        byUrl.set(url, thumb);
      }
      return thumb;
    }),
  );
}
