// Pure parts of scripts/standard-site-publish.mjs: post parsing, record
// building, the diff between the posts and the records on the PDS, and the
// error classification that decides whether a failure fails the build.
// No network and no file access here, so src/test covers it.

import { isTransient } from "./atproto.mjs";

export { isTransient };

export const DOCUMENT_COLLECTION = "site.standard.document";

/** Longest textContent sent to the PDS. */
export const MAX_TEXT_CONTENT = 100000;

/**
 * Parse a post's index.mdx source: frontmatter fields, draft flag, categories
 * (as tags) and the body as plain text. Returns null without frontmatter.
 */
export function parsePost(slug, source) {
  const content = source.replace(/\r\n/g, "\n");

  const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
  if (!frontmatterMatch) return null;

  const frontmatter = frontmatterMatch[1];
  const body = content.slice(frontmatterMatch[0].length);

  const get = (key) => {
    const match = frontmatter.match(
      new RegExp(`^${key}:\\s*["']?(.+?)["']?\\s*$`, "m"),
    );
    return match ? match[1] : null;
  };

  const draftMatch = frontmatter.match(/^draft:\s*(true|false)\s*$/m);
  const isDraft = draftMatch ? draftMatch[1] === "true" : false;

  // Extract categories/tags
  const categoriesMatch = frontmatter.match(
    /^categories:\s*\n((?:\s+-\s+.+\n?)*)/m,
  );
  let tags = [];
  if (categoriesMatch) {
    tags = categoriesMatch[1]
      .split("\n")
      .map((line) =>
        line
          .replace(/^\s+-\s+/, "")
          .replace(/^["']|["']$/g, "")
          .trim(),
      )
      .filter(Boolean);
  }

  // Extract plain text from body (strip MDX/markdown syntax)
  let stripped = body
    .replace(/import\s+.*?from\s+['"].*?['"]\s*;?\s*/g, "")
    .replace(/export\s+.*?;?\s*/g, "");
  // Loop HTML tag removal until stable to handle incomplete multi-char sequences
  let prev;
  do {
    prev = stripped;
    stripped = stripped.replace(/<[^>]+>/g, "");
  } while (stripped !== prev);
  const textContent = stripped
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/\[([^\]]+)\]\(.*?\)/g, "$1")
    .replace(/#{1,6}\s+/g, "")
    .replace(/[*_~`]+/g, "")
    .replace(/>\s+/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    slug,
    title: get("title"),
    pubDate: get("pubDate"),
    updatedDate: get("updatedDate"),
    description: get("description"),
    blueskyUri: get("blueskyUri"),
    isDraft,
    tags,
    textContent,
  };
}

/** The site-relative path a document record points at. */
export const postPath = (slug) => `/post/${slug}/`;

/**
 * The site.standard.document record for a post, without bskyPostRef (that
 * needs the network; see resolveBskyPostRef).
 */
export function buildRecord(post, publicationUri) {
  const record = {
    $type: DOCUMENT_COLLECTION,
    site: publicationUri,
    title: post.title,
    path: postPath(post.slug),
    publishedAt: new Date(post.pubDate).toISOString(),
    textContent: post.textContent.slice(0, MAX_TEXT_CONTENT),
  };

  if (post.description) record.description = post.description;
  if (post.updatedDate)
    record.updatedAt = new Date(post.updatedDate).toISOString();
  if (post.tags.length > 0) record.tags = post.tags;
  return record;
}

/**
 * The comments link (Juttu) for a post: site.standard.document.bskyPostRef
 * ties the article to a Bluesky post whose reply thread is the comment
 * section. The ref already on the record (e.g. linked in-widget via
 * #comments-setup) is kept, so a content edit never wipes it; a frontmatter
 * `blueskyUri` is authoritative when it resolves.
 *
 * @param {{ slug: string, blueskyUri?: string | null }} post
 * @param {{ uri: string, cid: string } | undefined} existingRef
 * @param {{ toAtUri: (uri: string) => Promise<string | null>, fetchCid: (atUri: string) => Promise<string | null>, warn?: (message: string) => void }} deps
 */
export async function resolveBskyPostRef(post, existingRef, deps) {
  let ref = existingRef ?? undefined;
  if (!post.blueskyUri) return ref;
  const atUri = await deps.toAtUri(post.blueskyUri);
  if (atUri && atUri !== ref?.uri) {
    const cid = await deps.fetchCid(atUri);
    if (cid) {
      ref = { uri: atUri, cid };
    } else {
      deps.warn?.(
        `  ! ${post.slug}: could not resolve CID for ${post.blueskyUri} (leaving comments unlinked)`,
      );
    }
  }
  return ref;
}

/** The last segment of an AT-URI. */
export const rkeyOf = (uri) => uri.split("/").pop();

/**
 * Index listRecords output by rkey, and by `path` to find a post's previous
 * record when its rkey changed (pre-TID slug key, or an edited pubDate/slug).
 */
export function indexRecords(records) {
  const byRkey = new Map();
  const byPath = new Map();
  for (const record of records) {
    byRkey.set(rkeyOf(record.uri), record);
    if (record.value?.path) byPath.set(record.value.path, record);
  }
  return { byRkey, byPath };
}

/**
 * The record a post already has: `current` under its own rkey, else
 * `previous` under an older rkey with the same path (to be moved).
 */
export function matchExisting(index, rkey, path) {
  const current = index.byRkey.get(rkey);
  const previous = current ? undefined : index.byPath.get(path);
  return { current, previous, existing: current ?? previous };
}

/**
 * True when every synced field matches. textContent and tags MUST be
 * included: body-only edits (the common case) leave title, description and
 * dates untouched, so omitting them makes every body change look unchanged
 * and the record never re-syncs.
 */
export function sameRecord(value, record) {
  return (
    value.title === record.title &&
    value.path === record.path &&
    value.publishedAt === record.publishedAt &&
    value.description === record.description &&
    value.updatedAt === record.updatedAt &&
    value.textContent === record.textContent &&
    JSON.stringify(value.tags || []) === JSON.stringify(record.tags || []) &&
    JSON.stringify(value.bskyPostRef || null) ===
      JSON.stringify(record.bskyPostRef || null)
  );
}

/**
 * Rkeys to delete: records of posts that no longer exist or are drafts now,
 * records left behind by a pubDate/slug change, and migrated slug-keyed
 * records. `keep` holds previous records whose replacement failed to write.
 */
export function rkeysToDelete(byRkey, publishedRkeys, keep = new Set()) {
  return [...byRkey.keys()].filter(
    (rkey) => !publishedRkeys.has(rkey) && !keep.has(rkey),
  );
}

/**
 * True when the PDS refused the request itself (a 4xx other than 408 and
 * 429). Retrying won't help, so a rejected write fails the build.
 */
export function isRejection(err) {
  const status = err?.status;
  return (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    !isTransient(err)
  );
}
