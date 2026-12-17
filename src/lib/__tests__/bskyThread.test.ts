import { describe, expect, it } from "vitest";
import { countThreadReplies } from "../bskyThread";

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
