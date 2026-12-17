// Pure helpers for bluesky-autolink.mjs (no network, no fs), so the matching
// and frontmatter rules are unit-tested in src/data/__tests__/blueskyAutolink.test.ts.

const SITE_HOSTS = new Set(["gui.do", "www.gui.do"]);

/**
 * The post slug a URL points at, or null. Matches https://gui.do/post/<slug>
 * with or without trailing slash, query or hash. The /post/ index itself and
 * deeper paths (e.g. /post/<slug>/index.md) count only for the slug segment.
 */
export function slugFromUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!SITE_HOSTS.has(url.hostname)) return null;
  const m = url.pathname.match(/^\/post\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Every URL a post record links to: external embed (plain or with media) and link facets. */
export function linkedUrls(record) {
  const urls = [];
  const embed = record?.embed;
  if (embed?.external?.uri) urls.push(embed.external.uri);
  if (embed?.media?.external?.uri) urls.push(embed.media.external.uri);
  for (const facet of record?.facets ?? []) {
    for (const f of facet?.features ?? []) {
      if (f?.$type === "app.bsky.richtext.facet#link" && f.uri) urls.push(f.uri);
    }
  }
  return urls;
}

/**
 * Map each slug in `wanted` to the earliest of `posts` (by createdAt) that
 * links to it. `posts` are feed post views ({ uri, record }) authored by the
 * site owner; replies and reposts must already be filtered out. The earliest
 * link is the announcement, later ones are usually reminders or quotes.
 */
export function matchAnnouncements(posts, wanted) {
  const found = new Map();
  for (const post of posts) {
    const createdAt = post?.record?.createdAt ?? "";
    for (const u of linkedUrls(post.record)) {
      const slug = slugFromUrl(u);
      if (!slug || !wanted.has(slug)) continue;
      const prev = found.get(slug);
      if (!prev || createdAt < prev.createdAt) {
        found.set(slug, { uri: post.uri, createdAt });
      }
    }
  }
  return found;
}

/** Frontmatter block of an MDX/MD file, or null when it has none. */
function frontmatter(source) {
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return m ? m[1] : null;
}

/** True when the frontmatter already carries a non-empty blueskyUri. */
export function hasBlueskyUri(source) {
  const fm = frontmatter(source);
  return !!fm && /^blueskyUri:\s*["']?\S/m.test(fm);
}

/** True when the frontmatter marks the post as a draft. */
export function isDraft(source) {
  const fm = frontmatter(source);
  return !!fm && /^draft:\s*true\s*$/m.test(fm);
}

/** Append `blueskyUri: "<atUri>"` as the last frontmatter line. */
export function addBlueskyUri(source, atUri) {
  const m = source.match(/^(---\r?\n[\s\S]*?)(\r?\n---)/);
  if (!m) throw new Error("no frontmatter");
  return (
    m[1] + `\nblueskyUri: "${atUri}"` + m[2] + source.slice(m[0].length)
  );
}
