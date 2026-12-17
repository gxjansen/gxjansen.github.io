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
