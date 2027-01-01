/**
 * Checks on the built site. They run when dist/ exists (after a local build)
 * and skip otherwise; the markdown-endpoints integration runs the sitemap
 * checks during every build as well.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  findDuplicateTitles,
  findMarkdownGaps,
  sitemapPaths,
} from "../integrations/markdown-endpoints";

const dist = path.resolve(process.cwd(), "dist");
const hasDist = fs.existsSync(path.join(dist, "sitemap-0.xml"));
const read = (file: string) => fs.readFileSync(path.join(dist, file), "utf-8");

describe.skipIf(!hasDist)("built site", () => {
  it("has a Markdown version (or an exemption) for every sitemap URL", () => {
    expect(findMarkdownGaps(dist)).toEqual([]);
  });

  it("has no duplicate titles among sitemap pages", () => {
    expect([...findDuplicateTitles(dist)]).toEqual([]);
  });

  it("keeps /api/ out of the sitemap and dates only some URLs", () => {
    expect(sitemapPaths(dist).some((p) => p.startsWith("/api/"))).toBe(false);
    const xml = read("sitemap-0.xml");
    const urls = xml.match(/<url>/g)?.length ?? 0;
    const lastmods = new Set(xml.match(/<lastmod>[^<]+<\/lastmod>/g) ?? []);
    expect(lastmods.size).toBeGreaterThan(1);
    expect(xml.match(/<lastmod>/g)?.length ?? 0).toBeLessThan(urls);
  });

  it("leaves the next-step and newsletter boxes out of event Markdown", () => {
    const eventDir = fs
      .readdirSync(path.join(dist, "events"), { withFileTypes: true })
      .find((e) => e.isDirectory());
    expect(eventDir).toBeDefined();
    const md = read(`events/${eventDir!.name}/index.md`);
    expect(md.toLowerCase()).not.toContain("what's next");
    expect(md).not.toContain("unsubscribe");
    expect(md.startsWith("---\ntitle: ")).toBe(true);
  });

  // The post text alone is about 470 KB, so this is a growth guard, not the
  // 500 KB the spec suggests for an llms-full.txt.
  it("keeps llms-full.txt under 900 KB, without event detail pages", () => {
    const full = read("llms-full.txt");
    expect(Buffer.byteLength(full)).toBeLessThan(900 * 1024);
    expect(full).not.toMatch(/# Source: https:\/\/gui\.do\/events\/[^/\s]+\//);
    expect(full).toContain("# Source: https://gui.do/events/\n");
  });

  it("declares the language of non-English posts", () => {
    expect(read("post/trustlogo-onderzoek/index.html")).toMatch(
      /<html lang="nl"/,
    );
    expect(
      read(
        "post/intervju-guido-jansen-ska-ta-reda-pa-varfor-kunderna-inte-handlar/index.html",
      ),
    ).toMatch(/<html lang="sv"/);
    expect(read("about/index.html")).toContain(
      '<meta property="og:locale" content="en_GB"',
    );
  });

  it("serves a full-text feed with working absolute image URLs", () => {
    const rss = read("rss.xml");
    const items = rss.match(/<item>/g)?.length ?? 0;
    expect(items).toBeGreaterThan(0);
    expect(rss.match(/<content:encoded>/g)?.length).toBe(items);
    expect(
      rss.match(/<author>x@gui\.do \(Guido X Jansen\)<\/author>/g)?.length,
    ).toBe(items);
    expect(rss).not.toContain("images/social-card.jpg");
    const media = [...rss.matchAll(/<media:content url="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(media).toHaveLength(items);
    for (const url of media) {
      expect(url.startsWith("https://gui.do/")).toBe(true);
      const file = path.join(dist, new URL(url).pathname);
      expect(fs.existsSync(file), url).toBe(true);
    }
  });
});
