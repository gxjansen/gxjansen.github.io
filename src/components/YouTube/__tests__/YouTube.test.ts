/**
 * YouTube embeds stay click-to-load and on youtube-nocookie.com:
 * - the shared wrapper passes a title and switches off lite-youtube's
 *   pre-click preconnects and its www.youtube.com IFrame API path;
 * - no component or post frames www.youtube.com directly;
 * - the production CSP no longer allows www.youtube.com frames.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const SRC = path.join(ROOT, "src");
const wrapper = fs.readFileSync(
  path.resolve(__dirname, "../YouTube.astro"),
  "utf8",
);

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : walk(full);
    }
    return /\.(astro|mdx|md|ts|tsx|js)$/.test(entry.name) ? [full] : [];
  });
}

describe("YouTube wrapper", () => {
  it("wraps the lite-youtube facade with a required title", () => {
    expect(wrapper).toContain(
      'import { YouTube as LiteYouTube } from "@astro-community/astro-embed-youtube"',
    );
    expect(wrapper).toMatch(/title: string;/);
    expect(wrapper).toContain(
      "<LiteYouTube id={id} title={title} playlabel={`Play: ${title}`} />",
    );
  });

  it("disables pre-click preconnects and the IFrame API path", () => {
    expect(wrapper).toContain("LiteYT.preconnected = true");
    expect(wrapper).toContain("el.needsYTApi = false");
  });

  it("titles the injected iframe", () => {
    expect(wrapper).toMatch(/iframe\.title = this\.dataset\.title/);
  });
});

describe("YouTube embeds across the site", () => {
  const files = walk(SRC);

  it("no source file frames www.youtube.com", () => {
    // Matches iframe src attributes and assignments; the JSON-LD embedUrl in
    // src/js/jsonLD.ts is metadata, not a frame.
    const framesYouTube =
      /\bsrc\s*=\s*\{?["'`]https:\/\/www\.youtube\.com\/embed/;
    const offenders = files.filter((file) =>
      framesYouTube.test(fs.readFileSync(file, "utf8")),
    );
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("no post imports the unwrapped package component", () => {
    const offenders = files.filter(
      (file) =>
        /\.mdx?$/.test(file) &&
        fs
          .readFileSync(file, "utf8")
          .includes("@astro-community/astro-embed-youtube"),
    );
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("every <YouTube> usage in content passes a title", () => {
    const missing = files
      .filter((file) => /\.mdx$/.test(file))
      .flatMap((file) =>
        (fs.readFileSync(file, "utf8").match(/<YouTube\b[^>]*\/>/g) ?? [])
          .filter((tag) => !/\btitle="[^"]+"/.test(tag))
          .map((tag) => `${path.relative(ROOT, file)}: ${tag}`),
      );
    expect(missing).toEqual([]);
  });

  it("the production CSP frames YouTube only via youtube-nocookie.com", () => {
    const toml = fs.readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
    const frameSrc = toml.match(/frame-src ([^;]+);/)?.[1] ?? "";
    expect(frameSrc).toContain("https://www.youtube-nocookie.com");
    expect(frameSrc).not.toContain("https://www.youtube.com");
  });
});
