import { markExternalLinks } from "./externalLinks";
import { API_HEADERS, withSecurityHeaders } from "./securityHeaders";

/**
 * What the middleware does to every response, kept out of src/middleware.ts
 * (which imports the astro:middleware virtual module) so it can be unit
 * tested.
 *
 * HTML pages get off-site links opened in a new tab. On-demand responses also
 * get the security headers netlify.toml sets for static files; prerendered
 * pages are served from disk and get those from netlify.toml itself. /api/*
 * routes (all on demand) also get `X-Robots-Tag: noindex`.
 */
export async function finalizeResponse(
  response: Response,
  {
    isPrerendered,
    siteHosts,
    pathname = "",
  }: { isPrerendered: boolean; siteHosts: string[]; pathname?: string },
): Promise<Response> {
  const rewritten = await rewriteLinks(response, siteHosts);
  if (isPrerendered) return rewritten;
  return withSecurityHeaders(
    rewritten,
    pathname.startsWith("/api/") ? API_HEADERS : {},
  );
}

async function rewriteLinks(
  response: Response,
  siteHosts: string[],
): Promise<Response> {
  if (!response.headers.get("content-type")?.includes("text/html"))
    return response;

  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(markExternalLinks(html, siteHosts), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
