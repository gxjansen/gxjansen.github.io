/**
 * Comment count for an article's Bluesky thread: every reply at every level,
 * not just the direct replies `replyCount` reports. Shared by the build
 * (BlogLayoutCenter.astro) and the client refresh (scripts/bskyEngagement.ts)
 * so both show the number of comments Juttu renders.
 */

/** Same depth the Juttu embed requests, so the count matches what it shows. */
export const THREAD_DEPTH = 10;

const ENDPOINT = "https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread";

interface ThreadNode {
  $type?: string;
  replies?: ThreadNode[];
}

/** Count all visible replies below `thread` (blocked and deleted posts skipped). */
export function countThreadReplies(thread: ThreadNode | undefined): number {
  let n = 0;
  for (const reply of thread?.replies ?? []) {
    if (reply?.$type !== "app.bsky.feed.defs#threadViewPost") continue;
    n += 1 + countThreadReplies(reply);
  }
  return n;
}

/** Thread reply count for a post at:// URI, or null on any failure. Never throws. */
export async function fetchThreadReplyCount(
  atUri: string,
): Promise<number | null> {
  try {
    const res = await fetch(
      `${ENDPOINT}?uri=${encodeURIComponent(atUri)}&depth=${THREAD_DEPTH}&parentHeight=0`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { thread?: ThreadNode };
    if (data.thread?.$type !== "app.bsky.feed.defs#threadViewPost") return null;
    return countThreadReplies(data.thread);
  } catch {
    return null;
  }
}

/** Thread reply counts for several posts, fetched in parallel. Failures are left out. */
export async function fetchThreadReplyCounts(
  atUris: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await Promise.all(
    [...new Set(atUris)].map(async (uri) => {
      const n = await fetchThreadReplyCount(uri);
      if (n !== null) out.set(uri, n);
    }),
  );
  return out;
}

/**
 * The one "interactions" total, used by the /post/ overview and summed the
 * same way as the article's split counts: likes + reposts + quotes + every
 * comment in the thread (direct replies when no thread count is known).
 */
export function engagementTotal(c: {
  likes: number;
  reposts: number;
  replies: number;
  quotes?: number;
  threadReplies?: number;
}): number {
  return c.likes + c.reposts + (c.quotes ?? 0) + (c.threadReplies ?? c.replies);
}
