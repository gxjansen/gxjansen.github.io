import { describe, it, expect } from "vitest";
import { newestRefs, ownedImage } from "../grainPhotos";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const CID = "bafkreibzpry3us3zjsuvyht7llyhasykzigldpl4gpsyn3qjsvy7ebitqi";
const owned = `https://cdn.bsky.app/img/feed_thumbnail/plain/${DID}/${CID}@jpeg`;

describe("ownedImage", () => {
  it("re-points Grain CDN URLs at the Bluesky CDN", () => {
    for (const url of [
      `https://cdn.grain.social/abc/feed_thumbnail/plain/${DID}/${CID}.jpg`,
      `https://cdn.grain.social/abc/feed_thumbnail/plain/${DID}/${CID}@jpeg`,
    ]) {
      expect(ownedImage(url, "feed_thumbnail")).toBe(owned);
    }
  });
  it("keeps URLs without a blob CID", () => {
    expect(ownedImage("https://example.com/a.jpg", "feed_thumbnail")).toBe(
      "https://example.com/a.jpg",
    );
    expect(ownedImage(undefined, "feed_thumbnail")).toBe("");
  });
});

describe("newestRefs", () => {
  const ref = (k: string, createdAt: string) => ({
    uri: `at://${DID}/social.grain.gallery/${k}`,
    createdAt,
  });

  it("merges live and snapshot refs, newest createdAt first", () => {
    const refs = newestRefs(
      [
        ref("new", "2026-12-16T10:00:00+01:00"),
        ref("a", "2026-11-20T00:00:00Z"),
      ],
      [
        ref("a", "2026-11-20T00:00:00Z"),
        ref("b", "2026-10-03T00:00:00Z"),
        ref("bad", "not a date"),
      ],
      2,
    );
    expect(refs.map((r) => r.uri.split("/").pop())).toEqual(["new", "a"]);
  });
});
