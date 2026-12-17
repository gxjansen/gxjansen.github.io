#!/usr/bin/env node
// Link recent posts to their Bluesky announcement.
//
// A post shows Bluesky likes, reposts, quotes and comments only when its
// frontmatter has `blueskyUri` (`npm run bluesky:link` sets it when it posts
// the announcement itself). Announcements posted by hand never got one. This
// script reads Guido's own top-level Bluesky posts, finds the earliest one
// linking to each unlinked post, and writes its at:// URI into the
// frontmatter. Run daily by the snapshot workflow, which opens a PR.
//
// Scope: published posts with a pubDate in the last --days days (default 120),
// so the feed crawl stays a few pages. Older posts: link them by hand.
//
// Usage:
//   node scripts/bluesky-autolink.mjs [--dry-run] [--days N] [--summary FILE]
//
// --summary writes one Markdown list line per linked post (for the PR body).
// Exits 0 when nothing needs linking. A feed fetch error exits non-zero and
// leaves every file untouched.
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  addBlueskyUri,
  hasBlueskyUri,
  isDraft,
  matchAnnouncements,
} from "./bluesky-autolink-lib.mjs";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const FEED = "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed";
const POSTS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src/content/post",
);
const DAY = 24 * 60 * 60 * 1000;
// Announcements can come a few days before the pubDate (scheduled posts).
const LEAD = 7 * DAY;
const MAX_PAGES = 60;

function parseArgs(argv) {
  const args = { dryRun: false, days: 120, summary: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--days") args.days = Number(argv[++i]);
    else if (argv[i] === "--summary") args.summary = argv[++i];
  }
  if (!Number.isFinite(args.days) || args.days <= 0) {
    throw new Error("--days must be a positive number");
  }
  return args;
}

/** Unlinked, published posts with a pubDate inside the window. */
function candidates(sinceMs) {
  const out = new Map();
  for (const slug of readdirSync(POSTS_DIR)) {
    const file = ["index.mdx", "index.md"]
      .map((f) => join(POSTS_DIR, slug, f))
      .find((f) => existsSync(f));
    if (!file) continue;
    const source = readFileSync(file, "utf8");
    if (isDraft(source) || hasBlueskyUri(source)) continue;
    const pub = source.match(/^pubDate:\s*["']?([^"'\n]+)/m)?.[1];
    const pubMs = pub ? Date.parse(pub) : NaN;
    if (!Number.isFinite(pubMs) || pubMs < sinceMs || pubMs > Date.now()) {
      continue;
    }
    out.set(slug, { file, source, pubMs });
  }
  return out;
}

/** Guido's own top-level posts created at or after `cutoffMs`, newest first. */
async function ownPosts(cutoffMs) {
  const posts = [];
  let cursor;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({
      actor: DID,
      filter: "posts_no_replies",
      limit: "100",
    });
    if (cursor) qs.set("cursor", cursor);
    const res = await fetch(`${FEED}?${qs}`);
    if (!res.ok) throw new Error(`getAuthorFeed: ${res.status}`);
    const data = await res.json();
    const feed = data.feed ?? [];
    for (const item of feed) {
      if (item.reason) continue; // a repost of someone else's post
      const post = item.post;
      if (post?.author?.did !== DID || post?.record?.reply) continue;
      posts.push({ uri: post.uri, record: post.record });
    }
    const last = feed.at(-1)?.post?.record?.createdAt;
    cursor = data.cursor;
    if (!cursor || !last || Date.parse(last) < cutoffMs) break;
  }
  return posts;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const todo = candidates(Date.now() - args.days * DAY);
  if (!todo.size) {
    console.log("No unlinked posts in the window.");
    return;
  }
  console.log(`Unlinked posts in the window: ${[...todo.keys()].join(", ")}`);

  const cutoff = Math.min(...[...todo.values()].map((p) => p.pubMs)) - LEAD;
  const posts = await ownPosts(cutoff);
  const found = matchAnnouncements(posts, new Set(todo.keys()));

  const lines = [];
  for (const [slug, { uri }] of found) {
    const { file, source } = todo.get(slug);
    const rkey = uri.split("/").pop();
    console.log(`  + ${slug} -> ${uri}`);
    lines.push(
      `- \`${slug}\`: https://bsky.app/profile/${DID}/post/${rkey}`,
    );
    if (!args.dryRun) writeFileSync(file, addBlueskyUri(source, uri));
  }
  for (const slug of todo.keys()) {
    if (!found.has(slug)) console.log(`  - ${slug}: no announcement found`);
  }
  if (args.summary && lines.length) {
    writeFileSync(args.summary, lines.join("\n") + "\n");
  }
  console.log(
    `${args.dryRun ? "[dry run] would link" : "Linked"} ${found.size} of ${todo.size}.`,
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
