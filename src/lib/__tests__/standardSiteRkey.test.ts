import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidTid } from "@atproto/syntax";
import { describe, expect, it } from "vitest";
import { standardSiteRkey } from "../../../scripts/standard-site-rkey.mjs";

const POSTS = join(__dirname, "../../content/post");

describe("standardSiteRkey", () => {
  it("returns a valid TID", () => {
    const rkey = standardSiteRkey("foo", "2026-05-31");
    expect(isValidTid(rkey)).toBe(true);
  });

  it("is deterministic and accepts a string or a Date for the same instant", () => {
    expect(standardSiteRkey("foo", "2026-06-25T06:00:00+02:00")).toBe(
      standardSiteRkey("foo", new Date("2026-06-25T04:00:00.000Z")),
    );
  });

  it("differs per slug on the same date and sorts by pubDate", () => {
    expect(standardSiteRkey("a", "2026-05-31")).not.toBe(
      standardSiteRkey("b", "2026-05-31"),
    );
    expect(
      standardSiteRkey("z", "2010-01-01") < standardSiteRkey("a", "2026-01-01"),
    ).toBe(true);
  });

  it("rejects an invalid pubDate", () => {
    expect(() => standardSiteRkey("foo", "not a date")).toThrow();
  });

  it("gives every post a unique valid TID", () => {
    const keys = new Set<string>();
    let n = 0;
    for (const slug of readdirSync(POSTS)) {
      let src: string;
      try {
        src = readFileSync(join(POSTS, slug, "index.mdx"), "utf8");
      } catch {
        continue;
      }
      const pub = src.match(/^pubDate:\s*["']?(.+?)["']?\s*$/m)?.[1];
      if (!pub) continue;
      const rkey = standardSiteRkey(slug, pub);
      expect(isValidTid(rkey), slug).toBe(true);
      keys.add(rkey);
      n++;
    }
    expect(n).toBeGreaterThan(40);
    expect(keys.size).toBe(n);
  });
});
