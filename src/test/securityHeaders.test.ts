import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { SECURITY_HEADERS, withSecurityHeaders } from "../lib/securityHeaders";
import { finalizeResponse } from "../lib/finalizeResponse";

const SITE_HOSTS = ["gui.do", "www.gui.do"];

/** What src/middleware.ts does with a context and next(). */
async function onRequest(
  { isPrerendered, pathname }: { isPrerendered: boolean; pathname?: string },
  next: () => Promise<Response>,
): Promise<Response> {
  return finalizeResponse(await next(), {
    isPrerendered,
    siteHosts: SITE_HOSTS,
    pathname,
  });
}

function html(body = '<a href="https://example.com/">x</a>'): Response {
  return new Response(body, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

describe("SECURITY_HEADERS", () => {
  it("matches the values netlify.toml sets for static files", () => {
    const toml = readFileSync("netlify.toml", "utf8");
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(toml).toContain(`${name} = "${value}"`);
    }
  });

  it("does not include a second Content-Security-Policy", () => {
    const names = Object.keys(SECURITY_HEADERS).map((n) => n.toLowerCase());
    expect(names).not.toContain("content-security-policy");
  });
});

describe("withSecurityHeaders", () => {
  it("adds every header", () => {
    const res = withSecurityHeaders(new Response("ok"));
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(res.headers.get(name)).toBe(value);
    }
  });

  it("keeps a header the route already set", () => {
    const res = withSecurityHeaders(
      new Response("ok", { headers: { "X-Frame-Options": "DENY" } }),
    );
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("copies responses with immutable headers", async () => {
    const redirect = Response.redirect("https://gui.do/ama/", 303);
    const res = withSecurityHeaders(redirect);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://gui.do/ama/");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
  });
});

describe("finalizeResponse (middleware)", () => {
  it("adds security headers to on-demand HTML and keeps the link rewrite", async () => {
    const res = await onRequest({ isPrerendered: false }, async () => html());
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(res.headers.get("Strict-Transport-Security")).toBe(
      SECURITY_HEADERS["Strict-Transport-Security"],
    );
    expect(await res.text()).toContain('target="_blank"');
  });

  it("adds security headers to on-demand non-HTML responses", async () => {
    const res = await onRequest(
      { isPrerendered: false },
      async () =>
        new Response("{}", { headers: { "content-type": "application/json" } }),
    );
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(res.headers.get("Permissions-Policy")).toBe(
      SECURITY_HEADERS["Permissions-Policy"],
    );
  });

  it("leaves prerendered pages to netlify.toml", async () => {
    const res = await onRequest({ isPrerendered: true }, async () => html());
    expect(res.headers.get("X-Frame-Options")).toBeNull();
  });

  it("marks /api/* responses noindex", async () => {
    const res = await onRequest(
      { isPrerendered: false, pathname: "/api/activity-feed/" },
      async () => html(),
    );
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
  });

  it("leaves other on-demand pages indexable", async () => {
    const res = await onRequest(
      { isPrerendered: false, pathname: "/bookshelf/" },
      async () => html(),
    );
    expect(res.headers.get("X-Robots-Tag")).toBeNull();
  });

  it("never adds a CSP header on top of Astro's", async () => {
    const res = await onRequest({ isPrerendered: false }, async () => html());
    expect(res.headers.get("content-security-policy")).toBeNull();
  });
});
