import { describe, expect, it } from "vitest";
import { hasNoindexMeta } from "../../scripts/test-robots.js";

describe("scripts/test-robots.js hasNoindexMeta", () => {
  it("spots a robots noindex meta in either attribute order", () => {
    expect(
      hasNoindexMeta('<meta name="robots" content="noindex,nofollow" />'),
    ).toBe(true);
    expect(hasNoindexMeta('<meta content="noindex" name="robots">')).toBe(true);
  });

  it("ignores indexable pages and other meta tags", () => {
    expect(hasNoindexMeta('<meta name="robots" content="index,follow">')).toBe(
      false,
    );
    expect(
      hasNoindexMeta('<meta name="description" content="noindex is a word">'),
    ).toBe(false);
    expect(hasNoindexMeta("<title>noindex</title>")).toBe(false);
  });
});
