/**
 * Security headers for on-demand (SSR) responses.
 *
 * netlify.toml's `[[headers]] for = "/*"` block only applies to files Netlify
 * serves from disk. Responses from the Astro SSR function (/bookshelf, /music,
 * /ama/q/[id], /api/*, server islands) don't get them, so the middleware adds
 * these. The values must match netlify.toml; src/test/securityHeaders.test.ts
 * checks that.
 *
 * No Content-Security-Policy here: Astro already sends a hash-based CSP header
 * on on-demand pages. A second CSP would be enforced on top (policies
 * intersect) and block the hashed inline scripts.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Frame-Options": "SAMEORIGIN",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
};

/**
 * Extra headers for /api/* responses. They are fragments and JSON for the
 * site's own scripts (the homepage activity feed, the AMA), not pages, so
 * search engines shouldn't index them.
 */
export const API_HEADERS: Readonly<Record<string, string>> = {
  "X-Robots-Tag": "noindex",
};

/**
 * Sets every security header (plus any `extra` ones) the response doesn't
 * already carry.
 */
export function applySecurityHeaders(
  headers: Headers,
  extra: Readonly<Record<string, string>> = {},
): void {
  for (const [name, value] of Object.entries({
    ...SECURITY_HEADERS,
    ...extra,
  })) {
    if (!headers.has(name)) headers.set(name, value);
  }
}

/**
 * Returns the response with the security headers (and any `extra` ones)
 * added. Responses with immutable headers (Response.redirect(), fetch()
 * results) are copied.
 */
export function withSecurityHeaders(
  response: Response,
  extra: Readonly<Record<string, string>> = {},
): Response {
  try {
    applySecurityHeaders(response.headers, extra);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    applySecurityHeaders(headers, extra);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}
