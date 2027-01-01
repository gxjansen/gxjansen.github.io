/**
 * scripts/lib/standard-site.mjs: the pure parts of the Standard.site publish
 * step (scripts/standard-site-publish.mjs). No network, no PDS.
 */
import { XRPCError } from "@atproto/api";
import { describe, expect, it, vi } from "vitest";
import {
  buildRecord,
  indexRecords,
  isRejection,
  isTransient,
  matchExisting,
  parsePost,
  postPath,
  resolveBskyPostRef,
  rkeysToDelete,
  sameRecord,
  type ParsedPost,
} from "../../scripts/lib/standard-site.mjs";

const SOURCE = `---
title: "Hello world"
pubDate: 2026-05-31
updatedDate: '2026-06-02'
description: A short post
blueskyUri: https://bsky.app/profile/gui.do/post/3abc
categories:
  - atproto
  - "community"
---
import Foo from '../../components/Foo.astro';

# Heading

Some **bold** and _italic_ text with [a link](https://example.com).

![alt](./img.png)

<Foo prop="x" />

> quoted



last line
`;

const PUB = "at://did:plc:x/site.standard.publication/p1";

function post(overrides: Partial<ParsedPost> = {}): ParsedPost {
  return { ...(parsePost("hello", SOURCE) as ParsedPost), ...overrides };
}

describe("parsePost", () => {
  it("reads frontmatter fields, tags and a plain-text body", () => {
    const p = parsePost("hello", SOURCE.replace(/\n/g, "\r\n"));
    expect(p).toEqual({
      slug: "hello",
      title: "Hello world",
      pubDate: "2026-05-31",
      updatedDate: "2026-06-02",
      description: "A short post",
      blueskyUri: "https://bsky.app/profile/gui.do/post/3abc",
      isDraft: false,
      tags: ["atproto", "community"],
      textContent:
        "Heading\n\nSome bold and italic text with a link.\n\nquoted\n\nlast line",
    });
  });

  it("flags drafts and returns null without frontmatter", () => {
    expect(
      parsePost("d", "---\ntitle: T\ndraft: true\n---\nbody")?.isDraft,
    ).toBe(true);
    expect(parsePost("d", "no frontmatter")).toBeNull();
  });

  it("strips HTML and JSX tags", () => {
    const p = parsePost("t", "---\ntitle: T\n---\n<p>one <em>two</em></p>");
    expect(p?.textContent).toBe("one two");
  });
});

describe("buildRecord", () => {
  it("builds a site.standard.document record", () => {
    expect(buildRecord(post(), PUB)).toEqual({
      $type: "site.standard.document",
      site: PUB,
      title: "Hello world",
      path: "/post/hello/",
      publishedAt: "2026-05-31T00:00:00.000Z",
      textContent: post().textContent,
      description: "A short post",
      updatedAt: "2026-06-02T00:00:00.000Z",
      tags: ["atproto", "community"],
    });
  });

  it("omits empty optional fields and caps textContent", () => {
    const record = buildRecord(
      post({
        description: null,
        updatedDate: null,
        tags: [],
        textContent: "x".repeat(100_005),
      }),
      PUB,
    );
    expect(record).not.toHaveProperty("description");
    expect(record).not.toHaveProperty("updatedAt");
    expect(record).not.toHaveProperty("tags");
    expect(record.textContent).toHaveLength(100_000);
  });
});

describe("resolveBskyPostRef", () => {
  const existing = { uri: "at://did:plc:x/app.bsky.feed.post/old", cid: "c0" };
  const deps = () => ({
    toAtUri: vi.fn(async () => "at://did:plc:x/app.bsky.feed.post/3abc"),
    fetchCid: vi.fn(async (): Promise<string | null> => "c1"),
    warn: vi.fn(),
  });

  it("keeps the record's ref when the post has no blueskyUri", async () => {
    const d = deps();
    await expect(
      resolveBskyPostRef({ slug: "s", blueskyUri: null }, existing, d),
    ).resolves.toBe(existing);
    expect(d.toAtUri).not.toHaveBeenCalled();
  });

  it("lets a frontmatter blueskyUri replace the ref", async () => {
    await expect(resolveBskyPostRef(post(), existing, deps())).resolves.toEqual(
      {
        uri: "at://did:plc:x/app.bsky.feed.post/3abc",
        cid: "c1",
      },
    );
  });

  it("skips the CID lookup when the ref already points there", async () => {
    const d = deps();
    const same = { uri: "at://did:plc:x/app.bsky.feed.post/3abc", cid: "c0" };
    await expect(resolveBskyPostRef(post(), same, d)).resolves.toBe(same);
    expect(d.fetchCid).not.toHaveBeenCalled();
  });

  it("keeps the old ref and warns when the CID can't be read", async () => {
    const d = deps();
    d.fetchCid.mockResolvedValue(null);
    await expect(resolveBskyPostRef(post(), existing, d)).resolves.toBe(
      existing,
    );
    expect(d.warn).toHaveBeenCalledWith(
      expect.stringContaining("could not resolve CID"),
    );
  });
});

describe("the diff against the PDS", () => {
  const listed = (rkey: string, value: Record<string, unknown>) => ({
    uri: `at://did:plc:x/site.standard.document/${rkey}`,
    value,
  });

  it("matches a post to its record by rkey, else by path", () => {
    const index = indexRecords([
      listed("tid1", { path: "/post/a/" }),
      listed("old-slug-key", { path: "/post/b/" }),
    ]);
    const a = matchExisting(index, "tid1", postPath("a"));
    expect(a.current?.uri).toMatch(/tid1$/);
    expect(a.previous).toBeUndefined();

    const b = matchExisting(index, "tid2", postPath("b"));
    expect(b.current).toBeUndefined();
    expect(b.previous?.uri).toMatch(/old-slug-key$/);
    expect(b.existing).toBe(b.previous);

    expect(
      matchExisting(index, "tid3", postPath("c")).existing,
    ).toBeUndefined();
  });

  it("sees body, tag and comment-link edits as changes", () => {
    const record = buildRecord(post(), PUB);
    const value = structuredClone(record);
    expect(sameRecord(value, record)).toBe(true);
    expect(sameRecord({ ...value, textContent: "edited" }, record)).toBe(false);
    expect(sameRecord({ ...value, tags: ["atproto"] }, record)).toBe(false);
    expect(
      sameRecord(value, {
        ...record,
        bskyPostRef: { uri: "at://u", cid: "c" },
      }),
    ).toBe(false);
  });

  it("treats a missing tags field like an empty list", () => {
    const record = buildRecord(post({ tags: [] }), PUB);
    expect(sameRecord({ ...record, tags: [] }, record)).toBe(true);
  });

  it("deletes records of unpublished posts, except kept previous ones", () => {
    const { byRkey } = indexRecords([
      listed("live", {}),
      listed("drafted", {}),
      listed("moved-failed", {}),
    ]);
    expect(
      rkeysToDelete(byRkey, new Set(["live"]), new Set(["moved-failed"])),
    ).toEqual(["drafted"]);
    expect(rkeysToDelete(byRkey, new Set(["live", "drafted"]))).toEqual([
      "moved-failed",
    ]);
  });
});

describe("error classification", () => {
  // XRPC ResponseType values: 1 Unknown (no HTTP response), 2 InvalidResponse.
  type Status = ConstructorParameters<typeof XRPCError>[0];
  const xrpc = (status: number) => new XRPCError(status as Status);

  it.each([
    ["network error (XRPC Unknown)", xrpc(1), true, false],
    ["invalid response", xrpc(2), true, false],
    ["500", xrpc(500), true, false],
    ["502", xrpc(502), true, false],
    ["429", xrpc(429), true, false],
    ["408", { status: 408 }, true, false],
    ["400", xrpc(400), false, true],
    ["401 (bad app password)", xrpc(401), false, true],
    ["403", xrpc(403), false, true],
    ["plain error", new Error("bug"), false, false],
  ])("%s: transient %s, rejection %s", (_label, err, transient, rejection) => {
    expect(isTransient(err)).toBe(transient);
    expect(isRejection(err)).toBe(rejection);
  });

  it("classifies a wrapped fetch failure as transient", () => {
    expect(isTransient(XRPCError.from(new TypeError("fetch failed")))).toBe(
      true,
    );
  });
});
