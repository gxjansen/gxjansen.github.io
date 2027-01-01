import { markExternalLinks } from "./externalLinks";
import { withSecurityHeaders } from "./securityHeaders";

/**
 * What the middleware does to every response, kept out of src/middleware.ts
 * (which imports the astro:middleware virtual module) so it can be unit
 * tested.
 *
 * HTML pages get off-site links opened in a new tab. On-demand responses also
 * get the security headers netlify.toml sets for static files; prerendered
 * pages are served from disk and get those from netlify.toml itself.
 */
export async function finalizeResponse(
  response: Response,
  { isPrerendered, siteHosts }: { isPrerendered: boolean; siteHosts: string[] },
): Promise<Response> {
  const rewritten = await rewriteLinks(response, siteHosts);
  return isPrerendered ? rewritten : withSecurityHeaders(rewritten);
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
