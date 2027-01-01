import { describe, it, expect } from "vitest";
import { getFaviconUrl } from "../pressUtils";

describe("pressUtils", () => {
  describe("getFaviconUrl", () => {
    it("returns the stored local favicon for a known host", () => {
      const result = getFaviconUrl("https://cxl.com/blog/some-article/");
      expect(result).toMatch(/\/cxl\.com\.png/);
      expect(result).not.toMatch(/^https?:/);
    });

    it("matches on the exact hostname, whatever the path or query", () => {
      const a = getFaviconUrl("https://www.emerce.nl/nieuws/x?utm=1#top");
      const b = getFaviconUrl("http://www.emerce.nl");
      expect(a).toMatch(/\/www\.emerce\.nl\.png/);
      expect(b).toBe(a);
    });

    it("never calls a third-party favicon service", () => {
      for (const url of [
        "https://cxl.com/",
        "https://unknown-site.example/",
        "https://subdomain.example.com/path?query=1",
      ]) {
        expect(getFaviconUrl(url)).not.toMatch(/google\.com|^https?:/);
      }
    });

    it("returns fallback icon for hosts without a stored favicon", () => {
      expect(getFaviconUrl("https://unknown-site.example/page")).toBe(
        "/assets/document-icon.svg",
      );
    });

    it("returns fallback icon for empty URL", () => {
      const result = getFaviconUrl("");
      expect(result).toBe("/assets/document-icon.svg");
    });

    it("returns fallback icon for invalid URLs", () => {
      const invalidUrls = [
        "not-a-url",
        "http://",
        "ftp://invalid",
        undefined,
        null,
      ];

      invalidUrls.forEach((url) => {
        // @ts-ignore - Testing invalid input
        const result = getFaviconUrl(url);
        expect(result).toBe("/assets/document-icon.svg");
      });
    });
  });
});
