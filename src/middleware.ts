import { defineMiddleware } from "astro:middleware";
import { finalizeResponse } from "./lib/finalizeResponse";

const siteHost = new URL(import.meta.env.SITE).hostname;
const SITE_HOSTS = [siteHost, `www.${siteHost}`];

/**
 * Opens off-site links in a new tab on every HTML page and adds the
 * netlify.toml security headers (plus noindex on /api/*) to on-demand
 * responses. Runs at build time
 * for prerendered pages and per request for on-demand ones.
 */
export const onRequest = defineMiddleware(async (context, next) =>
  finalizeResponse(await next(), {
    isPrerendered: context.isPrerendered,
    siteHosts: SITE_HOSTS,
    pathname: context.url.pathname,
  }),
);
