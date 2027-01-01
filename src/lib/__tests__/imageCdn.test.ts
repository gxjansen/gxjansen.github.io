import { describe, it, expect } from "vitest";
import { IMAGE_CDN_ENABLED, netlifyImage } from "../imageCdn";

const BSKY =
  "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:45uheisi25szrjvjurfpritx/bafkreiabc@jpeg";

describe("netlifyImage", () => {
  it("is off outside Netlify builds (no define in tests)", () => {
    expect(IMAGE_CDN_ENABLED).toBe(false);
    expect(netlifyImage(BSKY, { w: 96 })).toBe(BSKY);
  });

  it("routes Bluesky CDN images through /.netlify/images when enabled", () => {
    const out = netlifyImage(BSKY, { w: 96, h: 144, fit: "cover" }, true);
    expect(out.startsWith("/.netlify/images?")).toBe(true);
    const params = new URLSearchParams(out.split("?")[1]);
    expect(params.get("url")).toBe(BSKY);
    expect(params.get("w")).toBe("96");
    expect(params.get("h")).toBe("144");
    expect(params.get("fit")).toBe("cover");
    // Format is left to Netlify's content negotiation.
    expect(params.has("fm")).toBe(false);
  });

  it("percent-encodes the source URL", () => {
    const out = netlifyImage(BSKY, { w: 400 }, true);
    expect(out).toContain(
      "url=https%3A%2F%2Fcdn.bsky.app%2Fimg%2Ffeed_thumbnail%2Fplain%2Fdid%3Aplc%3A",
    );
    expect(out).toContain("%40jpeg");
  });

  it("only sends the options given, rounded to whole pixels", () => {
    const out = netlifyImage(BSKY, { h: 399.6 }, true);
    expect(out).toBe(`/.netlify/images?url=${encodeURIComponent(BSKY)}&h=400`);
  });

  it("leaves hosts that aren't allowlisted untouched", () => {
    for (const url of [
      "https://i.ytimg.com/vi/abc/hqdefault.jpg",
      "https://images.gr-assets.com/books/1.jpg",
      "http://cdn.bsky.app/img/feed_thumbnail/plain/x/y@jpeg",
      "https://cdn.bsky.app.evil.example/img/x",
      "/images/local.png",
      "not a url",
    ]) {
      expect(netlifyImage(url, { w: 100 }, true)).toBe(url);
    }
  });

  it("passes empty values through", () => {
    expect(netlifyImage(undefined, { w: 100 }, true)).toBeUndefined();
    expect(netlifyImage("", { w: 100 }, true)).toBe("");
  });
});
