import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  eventLastmods,
  frontmatterField,
  postLastmods,
} from "../sitemapLastmod";

describe("frontmatterField", () => {
  const src = `---\ntitle: "A: b"\npubDate: 2024-05-28\nupdatedDate: "2025-01-26"\n---\n\nupdatedDate: not this\n`;

  it("reads plain and quoted scalars from the frontmatter only", () => {
    expect(frontmatterField(src, "pubDate")).toBe("2024-05-28");
    expect(frontmatterField(src, "updatedDate")).toBe("2025-01-26");
    expect(frontmatterField(src, "title")).toBe("A: b");
    expect(frontmatterField(src, "missing")).toBeUndefined();
    expect(frontmatterField("no frontmatter", "pubDate")).toBeUndefined();
  });
});

describe("postLastmods", () => {
  it("prefers updatedDate over pubDate and keys by post URL", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lastmod-"));
    fs.mkdirSync(path.join(dir, "a"));
    fs.writeFileSync(
      path.join(dir, "a", "index.mdx"),
      "---\npubDate: 2020-01-01\nupdatedDate: 2021-02-03\n---\n",
    );
    fs.writeFileSync(path.join(dir, "b.md"), "---\npubDate: 2022-06-07\n---\n");
    fs.writeFileSync(path.join(dir, "c.md"), "---\ntitle: no date\n---\n");
    const map = postLastmods(dir);
    expect(map.get("/post/a/")).toBe("2021-02-03T00:00:00.000Z");
    expect(map.get("/post/b/")).toBe("2022-06-07T00:00:00.000Z");
    expect(map.has("/post/c/")).toBe(false);
    fs.rmSync(dir, { recursive: true });
  });

  it("finds a date for every real post", () => {
    const dir = path.resolve("src/content/post");
    const posts = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory());
    expect(postLastmods(dir).size).toBe(posts.length);
  });
});

describe("eventLastmods", () => {
  it("dates past events and skips upcoming ones", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const map = eventLastmods(
      [
        { id: "past", date: "2024-05-28" },
        { id: "future", date: "2027-04-29" },
        { id: "bad", date: "soon" },
      ],
      now,
    );
    expect(map.get("/events/past/")).toBe("2024-05-28T00:00:00.000Z");
    expect(map.has("/events/future/")).toBe(false);
    expect(map.has("/events/bad/")).toBe(false);
  });
});
