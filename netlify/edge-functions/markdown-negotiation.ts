import type { Config, Context } from "@netlify/edge-functions";

/**
 * Content negotiation: a request whose Accept header prefers text/markdown
 * gets the page's pre-built Markdown (written by
 * src/integrations/markdown-endpoints.ts as dist/<route>/index.md) instead of
 * the HTML, at the same URL.
 *
 * This replaces `[[redirects]]` rules with `conditions = {Header = ...}` in
 * netlify.toml. Netlify redirect conditions only support Language, Country,
 * Role and Cookie, so those rules never fired and every page returned HTML.
 *
 * The `header` matcher in the config below means the function only runs when
 * Accept mentions text/markdown. Browsers never send that, so regular page
 * views don't pay an edge invocation.
 */

/** q-value of a media type in an Accept header; 0 when absent. */
function qualityOf(accept: string, type: string): number {
  let best = 0;
  for (const part of accept.split(",")) {
    const [range, ...params] = part.trim().toLowerCase().split(";");
    if (range.trim() !== type) continue;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const value = q ? Number(q.slice(2)) : 1;
    if (Number.isFinite(value)) best = Math.max(best, value);
  }
  return best;
}

/**
 * True when the client asks for Markdown at least as strongly as HTML.
 * `text/markdown, text/html;q=0.9` -> true; `text/html, text/markdown;q=0.5`
 * -> false; `text/markdown;q=0` -> false.
 */
export function prefersMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  const md = qualityOf(accept, "text/markdown");
  return md > 0 && md >= qualityOf(accept, "text/html");
}

/**
 * Path of the pre-built Markdown for a page URL, or null for URLs that can't
 * be a page (files with an extension, such as /feed.xml or /about.md).
 * `/` -> `/index.md`, `/about/` -> `/about/index.md`, `/about` -> the same.
 *
 * Also null for paths starting with `//` or containing a backslash: resolved
 * against the site, `//evil.example/x` is a protocol-relative URL to another
 * host (and URL parsers treat `\` like `/`).
 */
export function markdownPathFor(pathname: string): string | null {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
  if (pathname.includes("\\")) return null;
  const last = pathname.split("/").pop() ?? "";
  if (last.includes(".")) return null;
  return pathname.endsWith("/")
    ? `${pathname}index.md`
    : `${pathname}/index.md`;
}

/**
 * Same-origin URL of the pre-built Markdown for a page URL, or null when there
 * is none or it would resolve to another origin.
 */
export function markdownUrlFor(pageUrl: URL): URL | null {
  const mdPath = markdownPathFor(pageUrl.pathname);
  if (!mdPath) return null;
  const mdUrl = new URL(mdPath, pageUrl.origin);
  return mdUrl.origin === pageUrl.origin ? mdUrl : null;
}

export default async (request: Request, context: Context) => {
  if (request.method !== "GET" && request.method !== "HEAD")
    return context.next();
  if (!prefersMarkdown(request.headers.get("accept"))) return context.next();

  const mdUrl = markdownUrlFor(new URL(request.url));
  if (!mdUrl) return context.next();

  const md = await fetch(mdUrl, { method: request.method });
  // Pages without a Markdown version (the AMA, newsletter, ...) fall back to
  // their HTML.
  if (!md.ok) return context.next();

  const headers = new Headers(md.headers);
  // On-demand .md endpoints (/now, /bookshelf) send CDN cache rules for their
  // own URL. This response varies on Accept at the page URL, so it must not
  // be cached under the page URL by those rules.
  headers.delete("Netlify-CDN-Cache-Control");
  headers.delete("CDN-Cache-Control");
  headers.delete("Netlify-Vary");
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("Content-Location", mdUrl.pathname);
  headers.set("Vary", "Accept");
  return new Response(md.body, { status: 200, headers });
};

export const config: Config = {
  path: "/*",
  excludedPath: [
    "/*.md",
    "/_astro/*",
    "/_server-islands/*",
    "/api/*",
    "/.netlify/*",
  ],
  header: { accept: "text/markdown" },
};
