import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";

/**
 * WCAG 2 A/AA accessibility gate.
 *
 * Audits one route per page template (plus every shared component) in BOTH
 * light and dark themes with axe-core, and fails on any violation. Dark mode
 * is the gap that previously let contrast bugs through, so every route is
 * checked in both themes.
 *
 * axe's "incomplete" colour-contrast results (text over gradients, images,
 * pseudo-elements, overlapping boxes: cases axe can't measure) are printed,
 * not failed, so contrast it can't verify still shows up in the log.
 *
 * Only prerendered routes are gated: CI serves the static build. The
 * on-demand routes (/bookshelf, /music, the /now server island) need live
 * upstream APIs; check those with `astro dev` by hand.
 */

const ROUTES = [
  "/",
  "/about/",
  "/appearances/",
  "/awards/",
  "/podcasts/",
  "/retainer/",
  "/training/",
  // A training detail page (template under /training/).
  "/training/atproto/",
  "/speaker/",
  "/communities/",
  "/contact/",
  "/overview/",
  "/newsletter/",
  "/projects/",
  "/privacy/",
  "/terms/",
  "/uses/",
  "/verify/",
  "/pfp/",
  "/domains/",
  "/where/",
  // Static half only; the live half is a server island.
  "/now/",
  "/canon/",
  "/colophon/",
  "/follow/",
  "/green/",
  "/slashes/",
  "/cv/",
  "/presentations/",
  // A presentation with a video and a long related-events list.
  "/presentations/persuasive-e-commerce/",
  "/events/",
  "/events/adobe-user-group-2015-04/",
  "/series/atproto/",
  "/authors/",
  "/authors/gxjansen/",
  "/ama/",
  "/post/",
  "/categories/technology/",
  "/post/better-not-waste-it/",
  // A post with an "On this page" index.
  "/post/doom-over-at-protocol/",
  // A post with Shiki code blocks (comment token contrast).
  "/post/self-hosted-github-runner-vps/",
  // The 404 page. `.html` so the static server in CI serves it too.
  "/404.html",
];

/**
 * Sitemap sections with no gated representative, and why. Anything else in
 * the sitemap must be covered by ROUTES (see the coverage test below).
 */
const SITEMAP_EXCLUDED: Record<string, string> = {
  "/bookshelf/":
    "on-demand route (live Bookhive data), not in the static build",
  "/music/": "on-demand route (live teal.fm data), not in the static build",
  "/api/*": "JSON endpoint, not a page",
};

/**
 * Template key for a path: top-level pages are their own template
 * ("/cv/"); anything deeper is grouped under its section ("/events/*").
 */
function templateKey(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length <= 1) return pathname;
  return `/${segments[0]}/*`;
}

const THEMES = ["light", "dark"] as const;

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function gotoThemed(page: Page, route: string, theme: string) {
  // Set the theme before any app script runs so the inline theme bootstrap
  // applies it on first paint (no flash, no double render).
  await page.addInitScript((t) => {
    try {
      localStorage.setItem("colorTheme", t);
    } catch {}
  }, theme);
  // Use domcontentloaded, not networkidle. Pages like /podcasts/ keep the
  // network busy (media embeds, players, analytics beacons), so networkidle
  // never settles and the audit times out — the flake that intermittently
  // blocked merges. axe samples the rendered DOM and computed CSS, which is
  // complete once the document parses and fonts load (handled below), so full
  // network idle buys nothing here.
  await page.goto(route, { waitUntil: "domcontentloaded" });
  // Sanity: the <html> element should carry the dark class in dark mode.
  if (theme === "dark") {
    await expect(page.locator("html")).toHaveClass(/dark/);
  }
  // Force every CSS animation/transition to its end state so axe never samples
  // a mid-fade frame (e.g. the logo's 2s opacity intro, which blends the text
  // toward the background and reads as a false low-contrast value). Also pin the
  // intro-animated logo to full opacity in case it is driven via JS.
  await page.addStyleTag({
    content: `*, *::before, *::after {
        animation-delay: 0s !important;
        animation-duration: 0s !important;
        transition: none !important;
      }
      .site-logo-text, .site-logo-icon { opacity: 1 !important; }`,
  });
  // Let fonts and any JS-driven content (timers) settle so axe samples the
  // final rendered state, not a transient one.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

type AxeResults = Awaited<ReturnType<AxeBuilder["analyze"]>>;

/** Lines printed per route before the rest is summarised as a count. */
const INCOMPLETE_LOG_LIMIT = 25;

/**
 * Print axe's "incomplete" colour-contrast nodes: text axe couldn't measure
 * (gradients, images, pseudo-elements, overlap). Informational only.
 */
function logIncompleteContrast(
  route: string,
  theme: string,
  incomplete: AxeResults["incomplete"],
) {
  const nodes = incomplete
    .filter((r) => r.id === "color-contrast")
    .flatMap((r) => r.nodes);
  if (nodes.length === 0) return;
  const lines = nodes.map((n) => {
    const data = [...n.any, ...n.all, ...n.none]
      .map((c) => c.data as Record<string, unknown> | null)
      .find((d) => d && typeof d === "object");
    const reason = (data?.messageKey as string | undefined) ?? "unknown";
    const ratio =
      typeof data?.contrastRatio === "number" && data.contrastRatio > 0
        ? ` ratio ${data.contrastRatio}`
        : "";
    return `    - ${n.target.join(" ")} [${reason}${ratio}]`;
  });
  const shown = lines.slice(0, INCOMPLETE_LOG_LIMIT);
  const rest = lines.length - shown.length;
  console.log(
    [
      `axe incomplete color-contrast on ${route} [${theme}]: ${nodes.length} node(s) to check by hand`,
      ...shown,
      ...(rest > 0 ? [`    … and ${rest} more`] : []),
    ].join("\n"),
  );
}

test("every sitemap section has a gated route", ({}, testInfo) => {
  // A static check; once is enough.
  test.skip(testInfo.project.name !== "chromium", "runs in one project");
  const dist = path.resolve("dist");
  const sitemaps = fs.existsSync(dist)
    ? fs.readdirSync(dist).filter((f) => /^sitemap-\d+\.xml$/.test(f))
    : [];
  // Local runs against `astro dev` may have no build yet; CI always builds
  // before the suite runs (playwright.config.ts webServer).
  test.skip(
    sitemaps.length === 0,
    "no dist/sitemap-*.xml; run `astro build` first",
  );
  const paths = sitemaps.flatMap((f) =>
    [
      ...fs
        .readFileSync(path.join(dist, f), "utf8")
        .matchAll(/<loc>([^<]+)<\/loc>/g),
    ].map((m) => new URL(m[1]).pathname),
  );
  const gated = new Set(ROUTES.map(templateKey));
  const missing = [...new Set(paths.map(templateKey))]
    .filter((key) => !gated.has(key) && !(key in SITEMAP_EXCLUDED))
    .sort();
  expect(
    missing,
    `Sitemap sections with no route in tests/a11y/wcag.spec.ts ROUTES. Add one representative page per section (or an entry in SITEMAP_EXCLUDED with a reason):\n${missing.join("\n")}`,
  ).toEqual([]);
});

// Inventory mode: set A11Y_INVENTORY=1 to collect all violations into a JSON
// summary instead of failing per-test. Used to scope remediation.
const INVENTORY = process.env.A11Y_INVENTORY === "1";
const inventory: Array<Record<string, unknown>> = [];

for (const theme of THEMES) {
  for (const route of ROUTES) {
    test(`${theme} :: ${route}`, async ({ page }) => {
      await gotoThemed(page, route, theme);
      const results = await new AxeBuilder({ page })
        .withTags(WCAG_TAGS)
        // The Astro dev toolbar is injected only by `astro dev`; it never ships
        // to production, so it must not gate the build.
        .exclude("astro-dev-toolbar")
        .analyze();

      logIncompleteContrast(route, theme, results.incomplete);

      if (INVENTORY) {
        for (const v of results.violations) {
          for (const n of v.nodes) {
            const checks = [...n.any, ...n.all, ...n.none];
            inventory.push({
              theme,
              route,
              id: v.id,
              impact: v.impact,
              target: n.target.join(" "),
              html: n.html.slice(0, 120),
              data: checks.map((c) => c.data).filter(Boolean),
            });
          }
        }
        return;
      }

      const summary = results.violations
        .map((v) => {
          const nodes = v.nodes
            .map((n) => {
              const data = [...n.any, ...n.all, ...n.none]
                .map((c) => c.data)
                .filter(Boolean);
              const cc = data.find(
                (
                  d,
                ): d is {
                  contrastRatio: number;
                  expectedContrastRatio: string;
                } => !!d && "contrastRatio" in (d as object),
              );
              const detail = cc
                ? ` (ratio ${cc.contrastRatio}, need ${cc.expectedContrastRatio})`
                : "";
              return `      - ${n.target.join(" ")}${detail}`;
            })
            .join("\n");
          return `  ${v.id} [${v.impact}] — ${v.help}\n${nodes}`;
        })
        .join("\n");
      expect(
        results.violations,
        `axe WCAG violations on ${route} [${theme}]:\n${summary}`,
      ).toEqual([]);
    });
  }
}

test.afterAll(() => {
  if (INVENTORY) {
    fs.writeFileSync(
      "/tmp/a11y-inventory.json",
      JSON.stringify(inventory, null, 2),
    );
  }
});
