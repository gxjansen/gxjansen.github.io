/**
 * Dev-only routes under /internal: the AMA card gallery and the card/OG
 * renderers it uses to tune card art, plus the UI style guide.
 *
 * They live outside src/pages and are injected only outside Netlify (local
 * dev, local builds, CI). On any Netlify build (`NETLIFY=true`: production,
 * deploy previews, branch deploys) the routes don't exist, so the site returns
 * a plain 404 and they stay out of the sitemap. No public URL may serve
 * card.png: it renders any `?q=` text as an on-brand AMA card, and deploy
 * previews are public too.
 */
import type { AstroIntegration } from "astro";

export const DEV_ROUTES = [
  {
    pattern: "/internal/ama/gallery",
    entrypoint: "./src/dev-routes/ama/gallery.astro",
  },
  {
    pattern: "/internal/ama/card.png",
    entrypoint: "./src/dev-routes/ama/card.png.ts",
  },
  {
    pattern: "/internal/ama/og.png",
    entrypoint: "./src/dev-routes/ama/og.png.ts",
  },
  {
    pattern: "/internal/styleguide",
    entrypoint: "./src/dev-routes/styleguide.astro",
  },
];

export function devRoutes(
  onNetlify: boolean = Boolean(process.env.NETLIFY),
): AstroIntegration {
  return {
    name: "dev-routes",
    hooks: {
      "astro:config:setup": ({ injectRoute, logger }) => {
        if (onNetlify) {
          logger.info("Netlify build: /internal routes not included");
          return;
        }
        for (const route of DEV_ROUTES) injectRoute(route);
      },
    },
  };
}
