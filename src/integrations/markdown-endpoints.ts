/**
 * markdown-endpoints integration
 *
 * After the Astro static build completes, this integration walks every built
 * HTML page that matches the content-page allowlist, extracts the
 * <main id="main-content"> region, converts it to Markdown via
 * node-html-markdown, and writes two sibling files:
 *
 *   dist/<route>/index.md  — served at /<route>/index.md
 *   dist/<route>.md        — served at /<route>.md  (flat alias)
 *
 * The homepage is included; its markdown lives at /index.md (no flat alias,
 * since "/.md" is meaningless). Each .md file starts with YAML frontmatter
 * (title, url, and updated where the page has a modified or published date).
 * The generated markdown, minus the event detail pages (the /events index
 * lists them), is additionally concatenated into dist/llms-full.txt
 * (llmstxt.org full companion).
 *
 * Conversion drops on-screen-only UI (buttons, forms, decorative images,
 * anything marked `data-md-skip`), uses the page's own H1 as the title, and
 * makes relative links absolute so they work from the .md and llms-full.txt.
 * Elements with `hidden` are still converted, so `<p hidden data-md-only>`
 * carries text meant only for the Markdown. Definition lists become bullet
 * lists ("**term**: description").
 *
 * Excluded: /ama, /api/*, *.xml, *.json, nav-data, rss,
 * 404, /styleguide, /categories/*, /authors/ (the index), /examples/*,
 * /internal/*, /overview.
 *
 * It ALSO generates dist/_headers with one exact-path rule per built page,
 * advertising machine-readable resources through an HTTP `Link:` header
 * (issue #190). Every static page gets the site-wide resources (sitemap,
 * llms.txt); content pages additionally get a
 * `rel="alternate"; type="text/markdown"` link to their own .md endpoint and
 * `Vary: Accept`, since netlify/edge-functions/markdown-negotiation.ts serves
 * the Markdown at the page URL to clients that ask for it.
 *
 * Finally it checks the build against the sitemap and fails it when a
 * sitemap URL has no Markdown version and no entry in MARKDOWN_EXEMPT_PATHS,
 * or when two sitemap pages share a <title>.
 *
 * Why generate `_headers` here instead of declaring the Link in netlify.toml?
 *   1. Per-page `.md` alternates need the concrete route URL, which a
 *      netlify.toml `[[headers]]` glob cannot interpolate into a value.
 *   2. Netlify's precedence when the SAME header is set in both netlify.toml
 *      and _headers (or across overlapping rules) is undocumented. Emitting
 *      one exact-path rule per page — and keeping the Link OUT of
 *      netlify.toml — means each request matches exactly one rule, so the
 *      result is deterministic regardless of Netlify's merge semantics.
 */

import type { AstroIntegration } from "astro";
import * as fs from "node:fs";
import * as path from "node:path";
import { NodeHtmlMarkdown } from "node-html-markdown";
import {
  HTMLElement,
  Node,
  TextNode,
  parse as parseHtml,
} from "node-html-parser";
import { buildLinkValue } from "../lib/linkHeader";

// ---------------------------------------------------------------------------
// HTTP Link header (agent resource discovery — issue #190)
// ---------------------------------------------------------------------------

// buildLinkValue lives in src/lib/linkHeader.ts so on-demand pages, which
// _headers does not reach, can send the same header.

/**
 * Renders a Netlify `_headers` rule block for a single exact path. Pages with
 * a Markdown version answer with Markdown or HTML depending on the Accept
 * header (markdown-negotiation edge function), so they send `Vary: Accept`.
 */
function renderHeaderRule(
  urlPath: string,
  linkValue: string,
  negotiated: boolean,
): string {
  const vary = negotiated ? "  Vary: Accept\n" : "";
  return `${urlPath}\n  Link: ${linkValue}\n${vary}`;
}

// ---------------------------------------------------------------------------
// Route filtering
// ---------------------------------------------------------------------------

/**
 * Returns true when a dist-relative pathname should receive a .md output.
 * pathname is like "about/index.html" or "post/my-slug/index.html".
 */
function isContentPage(pathname: string): boolean {
  // Normalise to forward-slashes, strip leading/trailing slashes
  const p = pathname.replace(/\\/g, "/").replace(/^\//, "");

  // Must be an HTML file
  if (!p.endsWith(".html")) return false;

  // Homepage is included; its .md is served at /index.md (no flat alias).
  if (p === "index.html") return true;

  // Exact exclusions (resolved to their index.html form)
  const excluded = new Set([
    "404.html",
    "404/index.html",
    "authors/index.html",
    "styleguide/index.html",
    "ama/index.html",
    "overview/index.html",
  ]);
  if (excluded.has(p)) return false;

  // Prefix exclusions
  const excludedPrefixes = [
    "api/",
    "categories/",
    "examples/",
    "internal/",
    "ama/q/",
    "_", // Astro build artefacts like _astro/
  ];
  for (const prefix of excludedPrefixes) {
    if (p.startsWith(prefix)) return false;
  }

  // Explicit allowlist of prefixes that SHOULD get .md
  const allowedPrefixes = [
    "about/",
    "services/",
    "communities/",
    "projects/",
    "speaker/",
    "appearances/",
    "contact/",
    "retainer/",
    "training/",
    "post/",
    "events/",
    "presentations/",
    "podcasts/",
    "slashes/",
    "follow/",
    "colophon/",
    "now/",
    "where/",
    "uses/",
    "cv/",
    "privacy/",
    "newsletter/",
    "canon/",
    "green/",
    "pfp/",
    "verify/",
    "domains/",
    "awards/",
    "series/",
    "authors/",
  ];

  // Top-level static pages written as plain "name/index.html"
  for (const prefix of allowedPrefixes) {
    if (p.startsWith(prefix)) return true;
  }

  return false;
}

/**
 * Prerendered pages with a live half (a server island) whose `.md` is served
 * by an on-demand endpoint instead: src/pages/now.md.ts and
 * src/pages/now/index.md.ts. /bookshelf is fully on demand and never reaches
 * this integration.
 */
const LIVE_MD_ROUTES = new Set(["now"]);

// ---------------------------------------------------------------------------
// HTML → Markdown conversion
// ---------------------------------------------------------------------------

const nhm = new NodeHtmlMarkdown(
  {
    keepDataImages: false,
    // Preserve code blocks; strip scripts/styles (nhm ignores them by default)
  },
  /* customTranslators */ undefined,
  /* customCodeBlockTranslators */ undefined,
);

/**
 * Converts a built page to Markdown. `pageUrl` is the page's absolute URL;
 * relative links and image sources are resolved against it, so they still
 * work from the flat `/<route>.md` alias and from llms-full.txt.
 */
export function extractMarkdown(
  htmlContent: string,
  filePath: string,
  pageUrl: string,
): string {
  const root = parseHtml(htmlContent, { comment: false });

  // Extract <title>
  const titleEl = root.querySelector("title");
  const rawTitle = titleEl?.text?.trim() ?? "";
  // Strip site-name suffixes like " | Community Builder" or " | Guido X Jansen"
  // The site appends " | <descriptor>" to page-specific titles on some pages.
  // We keep the first segment only when the full title contains a pipe.
  const title = rawTitle.includes(" | ")
    ? rawTitle.split(" | ")[0].trim()
    : rawTitle.trim();

  // Extract <main id="main-content">
  const main = root.querySelector("#main-content");
  if (!main) {
    // Fallback: use <main> or <body>
    const fallback = root.querySelector("main") ?? root.querySelector("body");
    if (!fallback) {
      return `# ${title}\n\n<!-- Could not extract content from ${filePath} -->\n`;
    }
    const md = nhm.translate(fallback.outerHTML);
    return buildOutput(title, md);
  }

  // Remove elements that pollute the markdown output
  for (const sel of [
    "script",
    "style",
    "noscript",
    "nav",
    "footer",
    // Noise / decorative
    ".page-wash",
    "[aria-hidden]",
    // Interactive UI means nothing in Markdown
    "button",
    "form",
    // Decorative images (empty alt)
    'img[alt=""]',
    // Per-component opt-out for anything else that only makes sense on screen
    "[data-md-skip]",
  ]) {
    main.querySelectorAll(sel).forEach((el) => el.remove());
  }

  // The page's own H1 is the Markdown title. Whatever sits before it in its
  // header (the handwritten kicker line) goes, so the output starts with the H1.
  const h1 = main.querySelector("h1");
  if (h1) {
    let prev = h1.previousElementSibling;
    while (prev) {
      const next = prev.previousElementSibling;
      prev.remove();
      prev = next;
    }
  }

  definitionListsToLists(main);
  absolutizeUrls(main, pageUrl);
  collapseLineBreaks(main);

  const md = tidyLines(nhm.translate(main.outerHTML));
  return h1 ? md.trim() + "\n" : buildOutput(title, md);
}

/**
 * Drops the single stray space that collapsed line breaks leave at the start
 * and end of lines. Deeper indents (nested lists) and two-space hard breaks
 * stay, and so does anything inside a code fence.
 */
function tidyLines(md: string): string {
  let inFence = false;
  return md
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      if (inFence) return line;
      return line
        .replace(/^ (?=\S)/, "")
        .replace(/(?<=\S) $/, "")
        .replace(/^(#{1,6}) {2,}/, "$1 ")
        .replace(/(?<=\S) {2,}(?=\S)/g, " ")
        .replace(
          /\[ +([^\]\n]*?) *\]\(|\[([^\]\n]*?) +\]\(/g,
          (_, a, b) => `[${a ?? b}](`,
        );
    })
    .join("\n");
}

/**
 * node-html-markdown prints `<dl>` terms and descriptions as loose lines.
 * Rewrites each list as `<ul>` with one "**term**: description" item per
 * term; several descriptions for one term are joined with commas.
 */
function definitionListsToLists(main: HTMLElement): void {
  for (const dl of main.querySelectorAll("dl")) {
    const rows: { term: string; descs: string[] }[] = [];
    for (const el of dl.querySelectorAll("dt, dd")) {
      if (el.rawTagName.toLowerCase() === "dt") {
        rows.push({ term: el.innerHTML.trim(), descs: [] });
      } else if (rows.length > 0) {
        rows[rows.length - 1].descs.push(el.innerHTML.trim());
      }
    }
    if (rows.length === 0) continue;
    const items = rows.map(({ term, descs }) =>
      descs.length > 0
        ? `<li><strong>${term}</strong>: ${descs.join(", ")}</li>`
        : `<li><strong>${term}</strong></li>`,
    );
    dl.replaceWith(`<ul>${items.join("")}</ul>`);
  }
}

/** Resolves relative `href`/`src` values against the page URL. */
function absolutizeUrls(main: HTMLElement, pageUrl: string): void {
  for (const [sel, attr] of [
    ["a[href]", "href"],
    ["img[src]", "src"],
  ] as const) {
    for (const el of main.querySelectorAll(sel)) {
      const value = el.getAttribute(attr);
      if (!value || /^[a-z][a-z0-9+.-]*:/i.test(value)) continue;
      try {
        el.setAttribute(attr, new URL(value, pageUrl).href);
      } catch {
        // Leave unparseable values alone
      }
    }
  }
}

/**
 * Replaces line breaks in text with a single space. node-html-markdown drops
 * a text node's leading whitespace when it contains a newline, so
 * `<strong>A.</strong>\n B` would become `**A.**B`. Code keeps its newlines.
 */
function collapseLineBreaks(node: Node): void {
  for (const child of node.childNodes) {
    if (child instanceof TextNode) {
      child.rawText = child.rawText.replace(/[ \t]*\r?\n\s*/g, " ");
    } else if (child instanceof HTMLElement) {
      const tag = child.rawTagName?.toLowerCase();
      if (tag !== "pre" && tag !== "code") collapseLineBreaks(child);
    }
  }
}

function buildOutput(title: string, body: string): string {
  const trimmed = body.trim();

  // If the converted markdown already starts with an H1 that matches the
  // title, skip prepending to avoid duplication.
  const startsWithTitle =
    title &&
    trimmed.startsWith("#") &&
    trimmed
      .slice(2, title.length + 4)
      .toLowerCase()
      .includes(title.toLowerCase().slice(0, 20));

  const header = title && !startsWithTitle ? `# ${title}\n\n` : "";

  return header + trimmed + "\n";
}

/**
 * Title, URL and last-updated date for a page's Markdown frontmatter. The
 * date comes from the page's article:modified_time, else
 * article:published_time (posts); other pages have none and leave it out.
 */
export function pageFrontmatter(
  htmlContent: string,
  pageUrl: string,
): { title: string; url: string; updated?: string } {
  const root = parseHtml(htmlContent, { comment: false });
  const title = root.querySelector("title")?.text?.trim() ?? "";
  const metaContent = (property: string) =>
    root
      .querySelector(`meta[property="${property}"]`)
      ?.getAttribute("content")
      ?.trim() || undefined;
  const updated =
    metaContent("article:modified_time") ??
    metaContent("article:published_time");
  return { title, url: pageUrl, ...(updated ? { updated } : {}) };
}

/** Prepends YAML frontmatter. JSON strings are valid YAML scalars. */
export function withFrontmatter(
  md: string,
  meta: { title: string; url: string; updated?: string },
): string {
  const lines = [
    "---",
    `title: ${JSON.stringify(meta.title)}`,
    `url: ${JSON.stringify(meta.url)}`,
    ...(meta.updated ? [`updated: ${JSON.stringify(meta.updated)}`] : []),
    "---",
    "",
  ];
  return lines.join("\n") + md;
}

/**
 * Event detail pages stay out of llms-full.txt: there are 200+ of them, each
 * a few lines, and the /events index already lists every one.
 */
export function inLlmsFull(routeSegment: string): boolean {
  return !/^events\/[^/]+$/.test(routeSegment);
}

// ---------------------------------------------------------------------------
// Build checks against the sitemap
// ---------------------------------------------------------------------------

/**
 * Sitemap URLs that have no static index.md, with the reason. Everything
 * else in the sitemap must have one; checkMarkdownCoverage fails the build
 * otherwise.
 */
export const MARKDOWN_EXEMPT_PATHS: Record<string, string> = {
  "/now/": "on-demand .md endpoint (src/pages/now/index.md.ts)",
  "/music/": "on-demand .md endpoint (src/pages/music/index.md.ts)",
  "/bookshelf/": "on-demand .md endpoint (src/pages/bookshelf/index.md.ts)",
  "/ama/": "interactive AMA page",
  "/authors/": "author index template page",
  "/overview/": "template page",
  "/terms/": "template page",
};

/** Paths ("/about/") of every URL in dist/sitemap-*.xml, index excluded. */
export function sitemapPaths(distDir: string): string[] {
  if (!fs.existsSync(distDir)) return [];
  const paths: string[] = [];
  for (const file of fs.readdirSync(distDir)) {
    if (!/^sitemap-\d+\.xml$/.test(file)) continue;
    const xml = fs.readFileSync(path.join(distDir, file), "utf-8");
    for (const [, loc] of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      paths.push(new URL(loc).pathname);
    }
  }
  return paths;
}

/** Sitemap paths with neither a dist/<path>/index.md nor an exemption. */
export function findMarkdownGaps(
  distDir: string,
  exempt: Record<string, string> = MARKDOWN_EXEMPT_PATHS,
): string[] {
  return sitemapPaths(distDir).filter(
    (p) => !(p in exempt) && !fs.existsSync(path.join(distDir, p, "index.md")),
  );
}

/**
 * Sitemap pages that share a <title>, as title -> paths. On-demand pages have
 * no built HTML and are skipped.
 */
export function findDuplicateTitles(distDir: string): Map<string, string[]> {
  const byTitle = new Map<string, string[]>();
  for (const p of sitemapPaths(distDir)) {
    const file = path.join(distDir, p, "index.html");
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, "utf-8");
    const title = parseHtml(html).querySelector("title")?.text?.trim() ?? "";
    byTitle.set(title, [...(byTitle.get(title) ?? []), p]);
  }
  return new Map([...byTitle].filter(([, paths]) => paths.length > 1));
}

/** Throws when the sitemap has Markdown gaps or duplicate titles. */
function checkBuild(distDir: string): void {
  const problems: string[] = [];
  const gaps = findMarkdownGaps(distDir);
  if (gaps.length > 0) {
    problems.push(
      `Sitemap URLs without a Markdown version (add the route to ` +
        `isContentPage or MARKDOWN_EXEMPT_PATHS): ${gaps.join(", ")}`,
    );
  }
  for (const [title, paths] of findDuplicateTitles(distDir)) {
    problems.push(`Duplicate <title> "${title}": ${paths.join(", ")}`);
  }
  if (problems.length > 0) {
    throw new Error(`markdown-endpoints: ${problems.join("\n")}`);
  }
}

// ---------------------------------------------------------------------------
// Integration
// ---------------------------------------------------------------------------

export function markdownEndpoints(): AstroIntegration {
  return {
    name: "markdown-endpoints",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const distDir = new URL(dir).pathname;
        logger.info("Generating markdown source endpoints…");

        let written = 0;
        let skipped = 0;

        // Collected for the _headers file: { urlPath, mdAlternate } per page.
        // urlPath is the canonical trailing-slash route ("/about/", "/"); every
        // static page gets one entry so it carries the site-wide Link header.
        const headerRoutes: { urlPath: string; mdAlternate: string | null }[] =
          [];

        // Collected for dist/llms-full.txt: the full markdown of every content
        // page, keyed by canonical URL so the companion file is deterministic.
        const fullParts: { url: string; md: string }[] = [];

        // Walk the dist directory recursively looking for index.html files
        const htmlFiles = findHtmlFiles(distDir);

        for (const absPath of htmlFiles) {
          const rel = path.relative(distDir, absPath);

          // Canonical route URL for this page. path.dirname() of "about/index.html"
          // is "about"; the root "index.html" becomes ".". Normalise separators
          // for URL use (Netlify builds on Linux, but be defensive).
          const routeSegment = path.dirname(rel).replace(/\\/g, "/");
          const urlPath = routeSegment === "." ? "/" : `/${routeSegment}/`;

          const isContent = isContentPage(rel);
          const mdAlternate = isContent
            ? routeSegment === "."
              ? "/index.md"
              : `/${routeSegment}.md`
            : null;

          // Record every static page for the _headers file (content or not).
          headerRoutes.push({ urlPath, mdAlternate });

          if (!isContent) {
            skipped++;
            continue;
          }

          let html: string;
          try {
            html = fs.readFileSync(absPath, "utf-8");
          } catch {
            logger.warn(`markdown-endpoints: could not read ${absPath}`);
            continue;
          }

          const pageUrl = `https://gui.do${urlPath}`;
          const md = extractMarkdown(html, rel, pageUrl);

          // Collect for the llms-full.txt companion (full content concat).
          if (inLlmsFull(routeSegment)) fullParts.push({ url: pageUrl, md });

          // Pages with live data get on-demand .md endpoints (see
          // LIVE_MD_ROUTES). A static index.md would shadow them, so only the
          // prerendered part is written, as intro.md, for the endpoint to read.
          if (LIVE_MD_ROUTES.has(routeSegment)) {
            fs.writeFileSync(
              path.join(path.dirname(absPath), "intro.md"),
              md,
              "utf-8",
            );
            written++;
            continue;
          }

          // The .md files start with frontmatter; llms-full.txt and intro.md
          // (above) take the bare Markdown.
          const mdFile = withFrontmatter(md, pageFrontmatter(html, pageUrl));

          // Write dist/<route>/index.md  (sibling to index.html)
          const indexMdPath = path.join(path.dirname(absPath), "index.md");
          fs.writeFileSync(indexMdPath, mdFile, "utf-8");

          // Write dist/<route>.md  (flat alias)
          // rel looks like "about/index.html" → flatName is "about"
          if (routeSegment && routeSegment !== ".") {
            const flatMdPath = path.join(distDir, `${routeSegment}.md`);
            // Ensure parent dir exists (for nested routes like post/slug)
            fs.mkdirSync(path.dirname(flatMdPath), { recursive: true });
            fs.writeFileSync(flatMdPath, mdFile, "utf-8");
          }

          written++;
        }

        logger.info(
          `markdown-endpoints: wrote ${written} .md files (${skipped} pages skipped).`,
        );

        writeLlmsFullFile(distDir, fullParts, logger);
        writeHeadersFile(distDir, headerRoutes, logger);
        checkBuild(distDir);
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Writes dist/_headers with one exact-path `Link` rule per built page.
 * Any content already present in dist/_headers (e.g. copied from public/) is
 * preserved as a prefix so we never clobber hand-authored rules.
 */
const HEADERS_MARKER =
  "# Generated by the markdown-endpoints integration (issue #190).";

/** The site-wide part every generated Link rule starts with. */
const GENERATED_LINK_PREFIX = "Link: </sitemap-index.xml>;";

/**
 * Removes `_headers` rules (a path line plus its indented header lines) that
 * carry a generated Link header, so only hand-written rules stay. Returns the
 * remaining text and how many rules were removed.
 */
export function stripGeneratedLinkRules(text: string): {
  text: string;
  removed: number;
} {
  const kept: string[] = [];
  let removed = 0;
  let rule: string[] = [];
  const flush = () => {
    if (rule.length === 0) return;
    const generated = rule.some((l) =>
      l.trim().startsWith(GENERATED_LINK_PREFIX),
    );
    if (generated) removed++;
    else kept.push(...rule);
    rule = [];
  };
  for (const line of text.split("\n")) {
    if (/^\S/.test(line) && !line.startsWith("#")) {
      flush();
      rule.push(line);
    } else if (rule.length > 0 && /^\s+\S/.test(line)) {
      rule.push(line);
    } else {
      flush();
      kept.push(line);
    }
  }
  flush();
  return { text: kept.join("\n"), removed };
}

export function writeHeadersFile(
  distDir: string,
  routes: { urlPath: string; mdAlternate: string | null }[],
  logger: { info(msg: string): void },
): void {
  // Deterministic ordering keeps deploy diffs and header output stable.
  const sorted = [...routes].sort((a, b) => a.urlPath.localeCompare(b.urlPath));

  const blocks = sorted.map((r) =>
    renderHeaderRule(r.urlPath, buildLinkValue(r.mdAlternate), !!r.mdAlternate),
  );

  const generated =
    `${HEADERS_MARKER}\n` +
    "# Advertises sitemap, llms.txt and per-page .md alternates via HTTP\n" +
    "# Link headers. Do not edit by hand — see\n" +
    "# src/integrations/markdown-endpoints.ts.\n\n" +
    blocks.join("\n");

  const headersPath = path.join(distDir, "_headers");
  let existing = "";
  if (fs.existsSync(headersPath)) {
    let current = fs.readFileSync(headersPath, "utf-8");
    // A _headers file left over from an earlier build already holds a
    // generated block. Its rules come first, so for a page whose Link changed
    // Netlify kept serving the old value. Keep only the hand-written part.
    const stale = current.indexOf(HEADERS_MARKER);
    if (stale !== -1) {
      current = current.slice(0, stale);
      logger.info(
        "markdown-endpoints: replaced a stale generated _headers block.",
      );
    }
    // Production deploys still served old Link values after the marker cut
    // (678 header rules instead of ~345): leftover generated rules without the
    // marker. Drop every rule that carries our Link header, marker or not.
    const { text: handWritten, removed } = stripGeneratedLinkRules(current);
    if (removed > 0) {
      current = handWritten;
      logger.info(
        `markdown-endpoints: dropped ${removed} leftover generated Link rules.`,
      );
    }
    if (current.trim()) existing = current.trimEnd() + "\n\n";
  }

  fs.writeFileSync(headersPath, existing + generated, "utf-8");
  logger.info(
    `markdown-endpoints: wrote _headers with ${sorted.length} Link rules.`,
  );
}

/**
 * Writes dist/llms-full.txt — the llmstxt.org "full" companion that
 * concatenates the complete markdown of every content page (event detail
 * pages excepted) into one file,
 * each section prefixed with its source URL. Deterministic ordering (by URL)
 * keeps deploy diffs stable.
 */
function writeLlmsFullFile(
  distDir: string,
  parts: { url: string; md: string }[],
  logger: { info(msg: string): void },
): void {
  const sorted = [...parts].sort((a, b) => a.url.localeCompare(b.url));

  const header =
    "# Guido X Jansen — gui.do (full content)\n\n" +
    "> Concatenated markdown of every content page on gui.do, following the\n" +
    "> llms.txt convention (https://llmstxt.org/); individual event pages are\n" +
    "> left out, the /events/ index lists them (each with its own .md). For\n" +
    "> the curated index see /llms.txt. Per-page markdown is also available\n" +
    "> at <page>.md.\n\n" +
    "---\n";

  const sections = sorted.map(
    (p) => `\n# Source: ${p.url}\n\n${p.md.trim()}\n`,
  );

  const out = header + sections.join("\n---\n");

  fs.writeFileSync(path.join(distDir, "llms-full.txt"), out, "utf-8");
  logger.info(
    `markdown-endpoints: wrote llms-full.txt (${sorted.length} pages).`,
  );
}

function findHtmlFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Skip Astro build-artefact dirs and Netlify dirs
      if (
        entry.name.startsWith("_") ||
        entry.name === ".netlify" ||
        entry.name === "node_modules"
      ) {
        continue;
      }
      results.push(...findHtmlFiles(fullPath));
    } else if (entry.isFile() && entry.name === "index.html") {
      results.push(fullPath);
    }
  }
  return results;
}
