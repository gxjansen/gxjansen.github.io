import { describe, it, expect } from "vitest";
import { renderAmaCard, renderAmaCardSvg } from "../lib/ama/render";
import { sanitizeQuestion } from "../lib/ama/sanitize";

/**
 * The AMA card renders untrusted visitor text with satori. Satori turns text
 * into glyph paths, so nothing from the question may survive as markup in the
 * SVG that resvg then rasterises.
 */
const HOSTILE = [
  "<svg onload=alert(1)>",
  '"><script>alert(document.domain)</script>',
  "<image href=https://evil.example/x.png />",
  "</text><foreignObject><iframe src=javascript:alert(1)></iframe></foreignObject>",
  "&lt;img src=x onerror=alert(1)&gt; &#x3C;svg&#x3E;",
];

describe("renderAmaCard with hostile input", () => {
  it.each(HOSTILE)("%s leaves no raw markup in the SVG", async (input) => {
    const svg = await renderAmaCardSvg(sanitizeQuestion(input));
    expect(svg.startsWith("<svg")).toBe(true);
    // Exactly one <svg> element: the card's own root.
    expect(svg.match(/<svg\b/g)).toHaveLength(1);
    for (const needle of [
      "<script",
      "onload",
      "onerror",
      "<foreignObject",
      "<iframe",
      "javascript:",
      "evil.example",
      "alert(",
      "&lt;",
    ]) {
      expect(svg).not.toContain(needle);
    }
  });

  it("still renders a PNG for hostile input", async () => {
    const png = await renderAmaCard(sanitizeQuestion(HOSTILE[0]));
    // PNG signature.
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });
});
