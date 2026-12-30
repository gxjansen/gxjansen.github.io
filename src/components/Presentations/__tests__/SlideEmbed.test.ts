/**
 * SlideEmbed must not contact slideshare.net before the visitor asks for the
 * slides: the server-rendered markup holds a button and the embed URL as
 * data, and a bundled script creates the titled iframe on click.
 * Astro components can't be rendered in this Vitest setup, so these are
 * source-level checks.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const source = fs.readFileSync(
  path.resolve(__dirname, "../SlideEmbed.astro"),
  "utf8",
);
const [, frontmatter = "", body = ""] =
  source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
const [markup = "", script = ""] = body.split("<script>");

describe("SlideEmbed", () => {
  it("renders no iframe in the server markup", () => {
    expect(markup).not.toMatch(/<iframe/);
  });

  it("renders an accessible load button with a visible label", () => {
    expect(markup).toMatch(/<button\s+type="button"/);
    expect(markup).toContain("Load slides from SlideShare");
  });

  it("keeps the embed URL and title as data attributes", () => {
    expect(frontmatter).toContain(
      "https://www.slideshare.net/slideshow/embed_code/key/${encodeURIComponent(slideshareKey)}",
    );
    expect(markup).toContain("data-embed-src={embedSrc}");
    expect(markup).toContain("data-title={title}");
  });

  it("creates a titled iframe only on click, from a bundled script", () => {
    // A plain <script> is bundled as a module, which the hash-based CSP
    // allows; is:inline would need its hash registered.
    expect(body).not.toContain("is:inline");
    expect(script).toContain('addEventListener(\n        "click"');
    expect(script).toContain('document.createElement("iframe")');
    expect(script).toMatch(/iframe\.title = container\.dataset\.title/);
  });

  it("uses no inline event handlers (blocked by the CSP)", () => {
    expect(markup).not.toMatch(/\son(load|error|click)=/);
  });
});
