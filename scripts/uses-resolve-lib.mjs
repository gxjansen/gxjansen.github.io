// Resolve step for scripts/snapshot-uses.mjs: matches the snapshot's item
// records to uses.at catalog things through @singi-labs/using-sdk, and copies
// icons and record photos into the repo. The records stay the source of
// truth; everything here is optional garnish. Nothing in this file may make
// the snapshot fail: uses.at being down, slow or rate limited only means
// fewer items are resolved.
//
// Network access (the SDK client, fetch) and the file system are injected so
// the tests can run it offline.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  IMG_HOST,
  firstImage,
  isListedThing,
  itemImageBlobUrl,
} from "@singi-labs/using-sdk";
import { isVague } from "./uses-snapshot-lib.mjs";

/**
 * @typedef {{ id: string, name: string, url?: string, iconFile?: string, iconUrl?: string }} ResolvedThing
 * @typedef {{ uri: string, cid?: string, value: Record<string, unknown>, thing?: ResolvedThing, resolvedAt?: string, resolvedCid?: string, photoFile?: string }} ResolvableRecord
 */

/** Icons are small re-encoded PNGs; anything bigger is not one of ours. */
export const ICON_MAX_BYTES = 256 * 1024;
/** Record photos are capped at 5 MB by the lexicon. */
export const PHOTO_MAX_BYTES = 5_000_000;
const FETCH_TIMEOUT_MS = 10_000;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = (/** @type {Uint8Array} */ b) =>
  PNG_MAGIC.every((byte, i) => b[i] === byte);

/**
 * Overall deadline for the whole catalog lookup. A dead host costs about 6 s
 * per call; this bounds the run however many batches there are.
 */
export const RESOLVE_DEADLINE_MS = 20_000;

/**
 * Downloads a thing's icon once. Reuses the file when the icon URL has not
 * changed. Returns the file name and the URL it came from, or null.
 *
 * @param {{ id: string, icon?: { url: string } }} view
 * @param {{ dir: string, previous?: ResolvedThing, fetch: typeof fetch, warn: (m: string) => void }} ctx
 * @returns {Promise<{ iconFile: string, iconUrl: string } | null>}
 */
export async function downloadIcon(view, ctx) {
  const url = view.icon?.url;
  if (!url) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== IMG_HOST) {
    ctx.warn(`icon for ${view.id}: refusing host ${parsed.hostname}`);
    return null;
  }
  if (!/^[a-z0-9]+$/i.test(view.id)) return null;
  const iconFile = `${view.id}.png`;
  const path = join(ctx.dir, iconFile);
  if (ctx.previous?.iconUrl === url && existsSync(path)) {
    return { iconFile, iconUrl: url };
  }
  try {
    const res = await ctx.fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > ICON_MAX_BYTES) throw new Error("too large");
    if (!isPng(bytes)) throw new Error("not a PNG");
    mkdirSync(ctx.dir, { recursive: true });
    writeFileSync(path, bytes);
    return { iconFile, iconUrl: url };
  } catch (err) {
    ctx.warn(
      `icon for ${view.id}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

/**
 * The resolve step. Returns the records with `thing`, `resolvedAt` and
 * `resolvedCid` set where the catalog has an approved thing for the record's
 * current cid. When the catalog cannot answer for a record, the previous
 * resolution survives only if it was made for the same cid; otherwise the
 * record stays unresolved. A record with `detail` set (named loosely by its
 * owner) is never looked up and never resolved: no product match for it.
 * Never throws.
 *
 * `resolvedAt` moves only when the resolution changes, so an unchanged
 * catalog does not produce a snapshot diff every day.
 *
 * @template {ResolvableRecord} R
 * @param {R[]} records
 * @param {{
 *   previous?: ResolvableRecord[],
 *   client: import("@singi-labs/using-sdk").UsesClient,
 *   fetch: typeof fetch,
 *   iconDir: string,
 *   now?: () => Date,
 *   deadlineMs?: number,
 *   warn?: (message: string) => void,
 * }} deps
 * @returns {Promise<R[]>}
 */
export async function resolveRecords(records, deps) {
  const warn = deps.warn ?? (() => {});
  const now = deps.now ?? (() => new Date());
  const prevByUri = new Map((deps.previous ?? []).map((r) => [r.uri, r]));
  const lookups = records.filter((r) => !isVague(r.value));

  /** @type {Map<string, any>} */
  const views = new Map();
  // Records the catalog could not answer for: pending, index behind the PDS,
  // lookup unavailable or not reached. A record in neither set has a definite
  // "no approved thing".
  const unknown = new Set(lookups.map((r) => r.uri));
  const cidOf = new Map(records.map((r) => [r.uri, r.cid]));
  try {
    const { items, stopped } = await deps.client.resolveItems(
      lookups.map((r) => r.uri),
      { deadlineMs: deps.deadlineMs ?? RESOLVE_DEADLINE_MS },
    );
    if (stopped) warn(`resolveItems stopped: ${stopped}`);
    for (const item of items) {
      const cid = cidOf.get(item.uri);
      if (item.status === "pending" || item.status === "unavailable") continue;
      if (item.cid && cid && item.cid !== cid) continue;
      unknown.delete(item.uri);
      if (item.status === "resolved" && item.thing && isListedThing(item.thing))
        views.set(item.uri, item.thing);
    }
  } catch (err) {
    warn(`resolve: ${err instanceof Error ? err.message : String(err)}`);
    views.clear();
    for (const r of lookups) unknown.add(r.uri);
  }

  /** @type {Map<string, ResolvedThing | null>} */
  const iconCache = new Map();
  const out = [];
  for (const record of records) {
    const { thing: _t, resolvedAt: _a, resolvedCid: _c, ...bare } = record;
    if (isVague(record.value)) {
      out.push(bare);
      continue;
    }
    const prev = prevByUri.get(record.uri);
    const carried =
      prev?.thing && prev.resolvedCid === record.cid
        ? { thing: prev.thing, resolvedAt: prev.resolvedAt }
        : null;

    const target = views.get(record.uri);

    if (target && record.cid) {
      if (!iconCache.has(target.id)) {
        const prevThing =
          prev?.thing?.id === target.id ? prev.thing : undefined;
        const icon = await downloadIcon(target, {
          dir: deps.iconDir,
          previous: prevThing,
          fetch: deps.fetch,
          warn,
        });
        iconCache.set(target.id, icon);
      }
      const icon = iconCache.get(target.id);
      /** @type {ResolvedThing} */
      const thing = { id: target.id, name: target.name };
      if (target.url) thing.url = target.url;
      if (icon) Object.assign(thing, icon);
      const same =
        prev?.resolvedCid === record.cid &&
        JSON.stringify(prev.thing) === JSON.stringify(thing);
      out.push({
        ...bare,
        thing,
        resolvedAt: same ? prev.resolvedAt : now().toISOString(),
        resolvedCid: record.cid,
      });
    } else if (unknown.has(record.uri) && carried) {
      out.push({
        ...bare,
        thing: carried.thing,
        resolvedAt: carried.resolvedAt,
        resolvedCid: record.cid,
      });
    } else {
      out.push(bare);
    }
  }
  return /** @type {R[]} */ (out);
}

const PHOTO_TYPES = /** @type {Record<string, string>} */ ({
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
});

/**
 * Downloads the first image of every record that has `images` through
 * com.atproto.sync.getBlob, named after the blob's cid so it downloads once.
 * Sets `photoFile` (relative to src/assets/images/uses/). A failed download
 * leaves the record without `photoFile`; the site-only `photo` override then
 * applies. Never throws.
 *
 * @template {ResolvableRecord} R
 * @param {R[]} records
 * @param {{ did: string, pds: string, dir: string, fetch: typeof fetch, warn?: (m: string) => void }} ctx
 * @returns {Promise<R[]>}
 */
export async function downloadPhotos(records, ctx) {
  const warn = ctx.warn ?? (() => {});
  const out = [];
  for (const record of records) {
    const { photoFile: _p, ...bare } = record;
    const first = firstImage(record.value);
    const cid = first?.cid;
    const ext = first ? PHOTO_TYPES[first.mimeType] : undefined;
    if (
      !first ||
      typeof cid !== "string" ||
      !/^[a-z0-9]+$/i.test(cid) ||
      !ext
    ) {
      out.push(bare);
      continue;
    }
    const file = `records/${cid}.${ext}`;
    const path = join(ctx.dir, file);
    try {
      if (!existsSync(path)) {
        const url = new URL(itemImageBlobUrl(ctx.pds, ctx.did, first));
        const res = await ctx.fetch(url, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS * 3),
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > PHOTO_MAX_BYTES) throw new Error("too large");
        mkdirSync(join(ctx.dir, "records"), { recursive: true });
        writeFileSync(path, bytes);
      }
      out.push({ ...bare, photoFile: file });
    } catch (err) {
      warn(
        `photo for ${record.uri}: ${err instanceof Error ? err.message : String(err)}`,
      );
      out.push(bare);
    }
  }
  return /** @type {R[]} */ (out);
}
