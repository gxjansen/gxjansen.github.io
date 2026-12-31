/**
 * VideoEmbed must not load anything from YouTube before the visitor clicks.
 * It renders the click-to-load YouTube wrapper (lite-youtube facade, player
 * on youtube-nocookie.com) and passes a descriptive title through.
 * Astro components can't be rendered in this Vitest setup, so these are
 * source-level checks.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const source = fs.readFileSync(
  path.resolve(__dirname, "../VideoEmbed.astro"),
  "utf8",
);
const page = fs.readFileSync(
  path.resolve(__dirname, "../../../pages/presentations/[slug].astro"),
  "utf8",
);

describe("VideoEmbed", () => {
  it("uses the click-to-load YouTube wrapper, not a raw iframe", () => {
    expect(source).toContain(
      'import YouTube from "@components/YouTube/YouTube.astro"',
    );
    expect(source).toMatch(/<YouTube id=\{youtubeId\} title=\{title\} \/>/);
    expect(source).not.toMatch(/<iframe/);
    expect(source).not.toContain("youtube.com/embed");
  });

  it("requires a title prop", () => {
    expect(source).toMatch(/title: string;/);
  });

  it("the presentation page passes descriptive embed titles", () => {
    expect(page).toMatch(
      /<VideoEmbed\s+youtubeId=\{youtubeId\}\s+title=\{`Video recording: \$\{title\}`\}\s*\/>/,
    );
    expect(page).toMatch(
      /<SlideEmbed\s+slideshareKey=\{slideshareKey\}\s+title=\{`Slides: \$\{title\}`\}\s*\/>/,
    );
  });

  it("the presentation page does not preconnect to YouTube or SlideShare", () => {
    expect(page).not.toMatch(/rel="preconnect"[^>]*youtube/);
    expect(page).not.toMatch(/rel="preconnect"[^>]*slideshare/);
  });
});
