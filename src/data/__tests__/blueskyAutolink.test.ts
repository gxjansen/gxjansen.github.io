import { describe, expect, it } from "vitest";
import {
  addBlueskyUri,
  hasBlueskyUri,
  isDraft,
  linkedUrls,
  matchAnnouncements,
  slugFromUrl,
} from "../../../scripts/bluesky-autolink-lib.mjs";

describe("slugFromUrl", () => {
  it("matches post URLs with and without trailing slash, query or hash", () => {
    expect(slugFromUrl("https://gui.do/post/foo/")).toBe("foo");
    expect(slugFromUrl("https://gui.do/post/foo")).toBe("foo");
    expect(slugFromUrl("https://gui.do/post/foo/?utm=x#c")).toBe("foo");
    expect(slugFromUrl("https://www.gui.do/post/foo/index.md")).toBe("foo");
  });

  it("ignores other hosts, other paths and junk", () => {
    expect(slugFromUrl("https://example.com/post/foo/")).toBeNull();
    expect(slugFromUrl("https://gui.do/about/")).toBeNull();
    expect(slugFromUrl("https://gui.do/post/")).toBeNull();
    expect(slugFromUrl("not a url")).toBeNull();
  });
});

describe("linkedUrls", () => {
  it("collects external embeds, embeds with media and link facets", () => {
    const record = {
      embed: {
        media: { external: { uri: "https://gui.do/post/b/" } },
      },
      facets: [
        {
          features: [
            {
              $type: "app.bsky.richtext.facet#link",
              uri: "https://gui.do/post/c",
            },
            { $type: "app.bsky.richtext.facet#mention", did: "did:plc:x" },
          ],
        },
      ],
    };
    expect(linkedUrls(record)).toEqual([
      "https://gui.do/post/b/",
      "https://gui.do/post/c",
    ]);
    expect(
      linkedUrls({ embed: { external: { uri: "https://gui.do/post/a/" } } }),
    ).toEqual(["https://gui.do/post/a/"]);
  });
});

describe("matchAnnouncements", () => {
  const post = (rkey: string, createdAt: string, url: string) => ({
    uri: `at://did:plc:me/app.bsky.feed.post/${rkey}`,
    record: { createdAt, embed: { external: { uri: url } } },
  });

  it("picks the earliest post per wanted slug and skips the rest", () => {
    const found = matchAnnouncements(
      [
        post("late", "2026-07-02T10:00:00Z", "https://gui.do/post/a/"),
        post("early", "2026-07-01T10:00:00Z", "https://gui.do/post/a/"),
        post("other", "2026-07-01T09:00:00Z", "https://gui.do/post/b/"),
      ],
      new Set(["a"]),
    );
    expect([...found.keys()]).toEqual(["a"]);
    expect(found.get("a")?.uri).toBe(
      "at://did:plc:me/app.bsky.feed.post/early",
    );
  });
});

describe("frontmatter helpers", () => {
  const src = '---\ntitle: "X"\ndraft: false\n---\n\nBody\n';

  it("detects blueskyUri and drafts", () => {
    expect(hasBlueskyUri(src)).toBe(false);
    expect(
      hasBlueskyUri(src.replace("draft", 'blueskyUri: "at://x"\ndraft')),
    ).toBe(true);
    expect(hasBlueskyUri("Body only, blueskyUri: x")).toBe(false);
    expect(isDraft(src)).toBe(false);
    expect(isDraft(src.replace("draft: false", "draft: true"))).toBe(true);
  });

  it("appends blueskyUri as the last frontmatter line and keeps the body", () => {
    expect(addBlueskyUri(src, "at://did:plc:me/app.bsky.feed.post/r")).toBe(
      '---\ntitle: "X"\ndraft: false\nblueskyUri: "at://did:plc:me/app.bsky.feed.post/r"\n---\n\nBody\n',
    );
  });
});
