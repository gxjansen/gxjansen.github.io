import { describe, expect, it } from "vitest";
import { countThreadReplies, engagementTotal } from "../bskyThread";

const post = (replies: object[] = []) => ({
  $type: "app.bsky.feed.defs#threadViewPost",
  replies,
});

describe("countThreadReplies", () => {
  it("counts replies at every level", () => {
    const thread = post([post([post(), post([post()])]), post()]);
    expect(countThreadReplies(thread)).toBe(5);
  });

  it("skips blocked and deleted replies and their subtrees", () => {
    const thread = post([
      post(),
      { $type: "app.bsky.feed.defs#blockedPost" },
      { $type: "app.bsky.feed.defs#notFoundPost", replies: [post()] },
    ]);
    expect(countThreadReplies(thread)).toBe(1);
  });

  it("returns 0 for a post without replies or no thread", () => {
    expect(countThreadReplies(post())).toBe(0);
    expect(countThreadReplies(undefined)).toBe(0);
  });
});

describe("engagementTotal", () => {
  it("adds likes, reposts, quotes and the thread comment count", () => {
    expect(
      engagementTotal({
        likes: 90,
        reposts: 21,
        quotes: 6,
        replies: 3,
        threadReplies: 15,
      }),
    ).toBe(132);
  });

  it("falls back to direct replies and treats missing quotes as 0", () => {
    expect(engagementTotal({ likes: 1, reposts: 2, replies: 3 })).toBe(6);
  });
});
