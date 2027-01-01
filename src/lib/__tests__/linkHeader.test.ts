import { describe, expect, it } from "vitest";
import { SITE_LINK_RESOURCES, buildLinkValue } from "../linkHeader";

describe("buildLinkValue", () => {
  it("advertises llms.txt as a Markdown describedby link", () => {
    expect(buildLinkValue(null)).toContain(
      '</llms.txt>; rel="describedby"; type="text/markdown"',
    );
  });

  it("does not point describedby at an HTML page", () => {
    for (const value of SITE_LINK_RESOURCES) {
      expect(value).not.toContain("/about/");
      expect(value).not.toContain("application/ld+json");
    }
  });

  it("lists the sitemap", () => {
    expect(buildLinkValue(null)).toContain(
      '</sitemap-index.xml>; rel="sitemap"',
    );
  });

  it("appends the page's Markdown alternate when there is one", () => {
    const value = buildLinkValue("/about.md");
    expect(
      value.endsWith('</about.md>; rel="alternate"; type="text/markdown"'),
    ).toBe(true);
    expect(buildLinkValue(null)).not.toContain('rel="alternate"');
  });
});
