// Record key for a post's site.standard.document record.
//
// The published Standard.site lexicon declares `key: "tid"`, and PDSes reject
// writes whose rkey is not a TID. The key must be stable across builds and
// known at build time (BaseHead renders <link rel="site.standard.document">),
// so it is derived, not generated: the TID timestamp is the post's pubDate plus
// a sub-second offset, and the clock id comes from the slug, both from a
// SHA-256 of the slug. Same slug + pubDate -> same TID, on every machine.
//
// Changing a post's pubDate or slug changes its rkey: the publish script then
// writes a new record and deletes the old one.
//
// Shared by scripts/standard-site-publish.mjs and src/layouts/BaseHead.astro.
import { createHash } from "node:crypto";

const S32 = "234567abcdefghijklmnopqrstuvwxyz";

/** Encode a non-negative BigInt as a 13-char base32-sortable TID. */
function encodeTid(value) {
  let out = "";
  for (let i = 0; i < 13; i++) {
    out = S32[Number(value & 31n)] + out;
    value >>= 5n;
  }
  return out;
}

/**
 * Deterministic TID for a post.
 * @param {string} slug post slug (directory name)
 * @param {string | Date} pubDate the post's pubDate (anything `new Date()` accepts)
 */
export function standardSiteRkey(slug, pubDate) {
  const ms = new Date(pubDate).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    throw new Error(`standardSiteRkey: invalid pubDate for ${slug}`);
  }
  const hash = createHash("sha256").update(slug).digest();
  const subSecond = BigInt(hash.readUInt32BE(0) % 1_000_000); // microseconds
  const clockId = BigInt(hash.readUInt16BE(4) & 0x3ff); // 10 bits
  const micros = BigInt(ms) * 1000n + subSecond;
  return encodeTid((micros << 10n) | clockId);
}
