import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import mdx from "@astrojs/mdx";
import icon from "astro-icon";
import netlify from "@astrojs/netlify";
import tailwindcss from "@tailwindcss/vite";
import * as path from "node:path";
import { contentValidationPlugin } from "./src/utils/content-validation-plugin.ts";
import { markdownEndpoints } from "./src/integrations/markdown-endpoints.ts";
import { devRoutes } from "./src/integrations/dev-routes.ts";
import { slashRedirects } from "./src/data/slashes.ts";

// https://astro.build/config
export default defineConfig({
  site: "https://gui.do",
  output: "static",
  // Astro 7 defaults to 'jsx', which drops whitespace between inline elements
  // (e.g. "<a>x</a> <em>y</em>" renders as "xy"). Keep the v6 behaviour.
  compressHTML: true,
  build: {
    inlineStylesheets: "auto", // Inline critical CSS automatically
  },
  // Prefetch destination HTML so View Transition swaps feel instant.
  // Without this, clicking a link on a slow connection sits on the old page
  // until the fetch completes — no native loading spinner under ClientRouter.
  prefetch: {
    defaultStrategy: "viewport",
    prefetchAll: false,
  },
  adapter: netlify({
    imageCDN: false,
  }),
  image: {
    // No remote domains: /podcasts artwork is downloaded and resized by
    // src/lib/podcastArt.ts, so a feed host outage can't fail the build.
    responsiveStyles: true,
    breakpoints: [360, 640, 768, 1024, 1280, 1600, 1920],
    service: {
      entrypoint: "astro/assets/services/sharp",
      config: {
        svg: {
          enabled: true,
        },
      },
    },
  },
  // Content Security Policy. Astro hashes every script it emits (including
  // is:inline ones) into a per-page <meta> CSP, so inline scripts no longer
  // need 'unsafe-inline'. The CSP header in netlify.toml still applies on top
  // (both policies are enforced) and covers directives a <meta> CSP can't set,
  // such as frame-ancestors. Styles stay on 'unsafe-inline': Shiki code blocks
  // and third-party widgets inject inline styles.
  security: {
    csp: {
      scriptDirective: {
        resources: [
          "'self'",
          "https://u.a11y.nl",
          "https://cdn.jsdelivr.net",
          "https://comments.gui.do",
        ],
      },
      styleDirective: {
        resources: ["'self'", "'unsafe-inline'"],
      },
      // ALTCHA runs its proof-of-work in a blob: worker. Without an explicit
      // worker-src, workers fall back to script-src, which has no blob:.
      // object-src and base-uri mirror netlify.toml; they matter most on
      // on-demand pages, which get this policy as a header and none of
      // netlify.toml's. frame-ancestors is left out: browsers ignore it in
      // the <meta> CSP of static pages (and warn), and on-demand pages send
      // X-Frame-Options from src/lib/securityHeaders.ts instead.
      directives: [
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
      ],
    },
  },

  // Trailing slash configuration - ensures all URLs have trailing slashes
  // This fixes canonical URL mismatches (e.g., /about vs /about/)
  trailingSlash: "always",

  // i18n configuration must match src/config/translations.json.ts
  i18n: {
    defaultLocale: "en",
    locales: ["en"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  // Redirects configuration using Astro's native redirects
  redirects: {
    // External redirects
    "/kit": { destination: "https://kit.co/gxjansen", status: 301 },
    "/call": {
      destination: "https://cal.gui.do/u/gxjansen",
      status: 301,
    },
    "/youtube": {
      destination: "https://www.youtube.com/c/GuidoJansen",
      status: 301,
    },
    "/video": {
      destination: "https://www.youtube.com/c/GuidoJansen",
      status: 301,
    },

    // Internal redirects
    "/categories": { destination: "/post", status: 301 },
    "/guidojansen": { destination: "/about", status: 301 },
    "/post/*": { destination: "/post/:splat", status: 301 },
    "/persuasive-ecommerce": { destination: "/", status: 301 },
    "/instagram": { destination: "/social", status: 301 },
    "/howtoweb": {
      destination: "/presentations/data-driven-decisions-meets-psychology",
      status: 301,
    },
    "/cards": { destination: "/cognitive-biases", status: 301 },
    "/bigger": {
      destination:
        "/presentations/still-a-b-testing-your-buttons-you-need-to-think-much-bigger",
      status: 301,
    },
    "/audio": { destination: "/podcasts", status: 301 },
    "/index.php": { destination: "/", status: 301 },
    "/images/*": { destination: "/", status: 301 },
    "/CV": { destination: "/cv", status: 301 },
    "/hireme": { destination: "/about", status: 301 },
    "/theme/contact-us/contact-us": { destination: "/about", status: 301 },
    "/theme/contact": { destination: "/about", status: 301 },
    "/presentation/*": { destination: "/presentations/:splat", status: 301 },

    // Slash page aliases (302), generated from src/data/slashes.ts
    ...slashRedirects(),
  },
  markdown: {
    shikiConfig: {
      theme: "dracula",
      wrap: true,
      transformers: [
        {
          // Dracula's comment colour is 3.0:1 on its background (WCAG AA
          // needs 4.5:1). Swap it for the lighter --color-code-comment token
          // (tailwind.css). Shiki matches replacement keys in lower case.
          name: "comment-contrast",
          preprocess(_code, options) {
            options.colorReplacements = {
              ...options.colorReplacements,
              "#6272a4": "var(--color-code-comment)",
            };
          },
        },
      ],
    },
  },
  integrations: [
    mdx({
      // Configure MDX to be more lenient
      extendMarkdownConfig: true,
      optimize: false,
    }),
    icon({
      include: {
        tabler: [
          "world-www",
          "aperture",
          "bike",
          "books",
          "box-multiple",
          "bulb",
          "camera",
          "calendar",
          "calendar-time",
          "chart-bar",
          "desk",
          "device-desktop",
          "device-gamepad-2",
          "device-tv",
          "door",
          "file-settings",
          "flask",
          "gauge",
          "headphones",
          "id-badge-2",
          "letter-g",
          "letter-j",
          "letter-x",
          "mail",
          "markdown",
          "message",
          "microphone",
          "player-play",
          "plug",
          "printer",
          "question-mark",
          "rss",
          "shoe",
          "shield-lock",
          "speakerphone",
          "terminal-2",
          "star",
        ],
        "simple-icons": [
          "firewalla",
          "astro",
          "audiobookshelf",
          "bitwarden",
          "bluesky",
          "cachyos",
          "codeberg",
          "elgato",
          "freshrss",
          "garmin",
          "ghostty",
          "githubactions",
          "grafana",
          "hetzner",
          "immich",
          "libreoffice",
          "listmonk",
          "minecraft",
          "obsidian",
          "obsstudio",
          "ollama",
          "opencode",
          "openrouter",
          "plex",
          "signal",
          "sony",
          "steam",
          "synology",
          "tangled",
          "umami",
          "yubico",
          "zedindustries",
          "zenbrowser",
          "whatsapp",
          "telegram",
          "reddit",
          "nvidia",
          "netlify",
          "mistralai",
          "mastodon",
        ],
      },
    }),
    sitemap({
      // Keep noindex pages out of the sitemap (mixed signal otherwise).
      filter: (page) =>
        !page.includes("/conference-terms") &&
        !page.includes("/examples/") &&
        !page.includes("/categories/") &&
        !page.includes("/styleguide") &&
        !page.endsWith("/blank/") &&
        !page.includes("/ama/q/") &&
        !page.includes("/internal/"),
      changefreq: "weekly",
      lastmod: new Date(),
      i18n: {
        defaultLocale: "en",
        locales: {
          en: "en",
        },
      },
    }),
    contentValidationPlugin(),
    markdownEndpoints(),
    devRoutes(),
  ],

  vite: {
    resolve: {
      alias: {
        "@icons": path.resolve("./src/icons"),
      },
    },
    build: {
      cssCodeSplit: true,
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
    },
    ssr: {
      external: ["sharp"],
    },
    css: {
      devSourcemap: true,
    },
    plugins: [tailwindcss()],
  },
});
