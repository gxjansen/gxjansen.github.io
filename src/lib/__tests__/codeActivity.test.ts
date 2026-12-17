import { describe, it, expect } from "vitest";
import {
  githubRows,
  mergeRows,
  parseTangledFeed,
  tangledRow,
  type FeedEntry,
  type GitHubEvent,
} from "../codeActivity";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

const ev = (
  type: string,
  repo: string,
  hours: number,
  payload?: GitHubEvent["payload"],
): GitHubEvent => ({
  type,
  repo: { name: repo },
  created_at: hoursAgo(hours),
  payload,
});

describe("githubRows", () => {
  it("groups by repo, counts PRs once and labels Singi Labs", () => {
    const rows = githubRows(
      [
        ev("PullRequestEvent", "singi-labs/sifa-docs", 1, {
          action: "merged",
          number: 7,
        }),
        ev("PullRequestEvent", "singi-labs/sifa-docs", 2, {
          action: "opened",
          number: 7,
        }),
        ev("PushEvent", "singi-labs/sifa-docs", 3),
        ev("PushEvent", "singi-labs/sifa-docs", 4),
        ev("DeleteEvent", "singi-labs/sifa-docs", 0),
        ev("IssueCommentEvent", "gxjansen/site", 0),
      ],
      false,
      NOW,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].at).toBe(Date.parse(hoursAgo(1)));
    expect(rows[0].item).toMatchObject({
      app: "github",
      title: "sifa-docs",
      sub: "Singi Labs",
      kind: "1 PR, 2 pushes/wk",
      url: "https://github.com/singi-labs/sifa-docs",
    });
  });

  it("falls back to the latest action outside the week", () => {
    const [row] = githubRows(
      [ev("CreateEvent", "gxjansen/new", 24 * 30, { ref_type: "repository" })],
      false,
      NOW,
    );
    expect(row.item.kind).toBe("Created the repo");
    expect(row.item.sub).toBeUndefined();
  });

  it("marks counts as lower bounds when the events were cut off", () => {
    const [row] = githubRows([ev("PushEvent", "gxjansen/a", 1)], true, NOW);
    expect(row.item.kind).toBe("1+ pushes/wk");
  });
});

const FEED = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title type="html"><![CDATA[[PR] feat(docs): a docs page]]></title>
    <link href="https://tangled.org/singi.dev/uses-web/pulls/38"/>
    <updated>${hoursAgo(1)}</updated>
  </entry>
  <entry>
    <title type="html"><![CDATA[[Commit e98b9a9] fix: match items & more
second line]]></title>
    <link href="https://tangled.org/singi.dev/uses-web/commit/e98b9a9"/>
    <updated>${hoursAgo(2)}</updated>
  </entry>
  <entry>
    <title type="html">[Commit 1234567] old &amp; done</title>
    <link href="https://tangled.org/singi.dev/uses-web/commit/1234567"/>
    <updated>${hoursAgo(24 * 10)}</updated>
  </entry>
  <entry>
    <title type="html">no date</title>
  </entry>
</feed>`;

describe("parseTangledFeed", () => {
  it("reads commits and PRs with their first line and time", () => {
    expect(parseTangledFeed(FEED)).toEqual([
      {
        kind: "pr",
        message: "feat(docs): a docs page",
        link: "https://tangled.org/singi.dev/uses-web/pulls/38",
        at: Date.parse(hoursAgo(1)),
      },
      {
        kind: "commit",
        message: "fix: match items & more",
        link: "https://tangled.org/singi.dev/uses-web/commit/e98b9a9",
        at: Date.parse(hoursAgo(2)),
      },
      {
        kind: "commit",
        message: "old & done",
        link: "https://tangled.org/singi.dev/uses-web/commit/1234567",
        at: Date.parse(hoursAgo(240)),
      },
    ]);
  });
});

describe("tangledRow", () => {
  const entries = parseTangledFeed(FEED);

  it("counts the week and shows the latest message", () => {
    const row = tangledRow("singi.dev", "uses-web", entries, NOW);
    expect(row?.item).toMatchObject({
      app: "tangled",
      title: "uses-web",
      kind: "1 commit, 1 PR/wk",
      sub: "Singi Labs · feat(docs): a docs page",
      url: "https://tangled.org/singi.dev/uses-web",
    });
  });

  it("marks a full feed that ends inside the week", () => {
    const full: FeedEntry[] = Array.from({ length: 100 }, (_, i) => ({
      kind: "commit",
      message: `c${i}`,
      link: "",
      at: Date.parse(hoursAgo(i / 10)),
    }));
    const row = tangledRow("gui.do", "x", full, NOW);
    expect(row?.item.kind).toBe("100+ commits/wk");
    expect(row?.item.sub).toBe("c0");
  });

  it("returns null for an empty feed", () => {
    expect(tangledRow("gui.do", "x", [], NOW)).toBeNull();
  });
});

describe("mergeRows", () => {
  const row = (app: string, title: string, at: number) => ({
    at,
    item: { type: "code" as const, app, time: "", kind: "", title },
  });

  it("keeps the newest row per repo name, newest first, capped", () => {
    const merged = mergeRows(
      [
        row("github", "sifa-lexicons", 1),
        row("tangled", "Sifa-Lexicons", 5),
        row("github", "other", 3),
        row("github", "third", 2),
      ],
      2,
    );
    expect(merged.map((r) => [r.item.app, r.item.title])).toEqual([
      ["tangled", "Sifa-Lexicons"],
      ["github", "other"],
    ]);
  });
});
