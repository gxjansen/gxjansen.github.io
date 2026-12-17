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

/**
 * @typedef {{ id: string, name: string, url?: string, iconFile?: string, iconUrl?: string }} ResolvedThing
 * @typedef {{ uri: string, cid?: string, value: Record<string, unknown>, thing?: ResolvedThing, resolvedAt?: string, resolvedCid?: string, photoFile?: string }} ResolvableRecord
 */

/** getItemThings takes up to 100 uris, getThings up to 25 ids. */
export const ITEM_BATCH = 100;
export const THING_BATCH = 25;

/** Icons are small re-encoded PNGs; anything bigger is not one of ours. */
export const ICON_MAX_BYTES = 256 * 1024;
/** Record photos are capped at 5 MB by the lexicon. */
export const PHOTO_MAX_BYTES = 5_000_000;
const ICON_HOST = "img.uses.at";
const FETCH_TIMEOUT_MS = 10_000;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = (/** @type {Uint8Array} */ b) =>
  PNG_MAGIC.every((byte, i) => b[i] === byte);

/** @param {unknown} thing */
export function isApproved(thing) {
  const t = /** @type {Record<string, unknown> | null | undefined} */ (thing);
  return (
    !!t &&
    t.discoverable === true &&
    (t.status === undefined || t.status === "approved")
  );
}

/**
 * @template T
 * @param {T[]} list
 * @param {number} size
 * @returns {T[][]}
 */
function chunk(list, size) {
  /** @type {T[][]} */
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Looks up the catalog thing of every record. Returns uri -> thing view for
 * the records the catalog answered for, and the set of uris it could not
 * answer for (pending, index behind the PDS, failed batch). A record absent
 * from both has a definite "no approved thing".
 *
 * @param {{ uri: string, cid?: string }[]} records
 * @param {import("@singi-labs/using-sdk").UsesClient} client
 * @param {(message: string) => void} warn
 */
export async function lookupThings(records, client, warn) {
  /** @type {Map<string, any>} */
  const views = new Map();
  /** @type {Set<string>} */
  const unknown = new Set();
  const cidOf = new Map(records.map((r) => [r.uri, r.cid]));
  let stop = false;

  for (const batch of chunk(
    records.map((r) => r.uri),
    ITEM_BATCH,
  )) {
    if (stop) {
      for (const uri of batch) unknown.add(uri);
      continue;
    }
    const res = await client.getItemThings(batch);
    if (!res.ok) {
      warn(`getItemThings: ${res.error}`);
      for (const uri of batch) unknown.add(uri);
      // A rate limit or an outage will not clear within this run.
      if (res.error === "rate_limited" || res.error === "unavailable")
        stop = true;
      continue;
    }
    const answered = new Set();
    for (const entry of res.value.items) {
      answered.add(entry.uri);
      const cid = cidOf.get(entry.uri);
      if (entry.pending || (entry.cid && cid && entry.cid !== cid)) {
        unknown.add(entry.uri);
      } else if (isApproved(entry.thing) || entry.thing?.status === "merged") {
        views.set(entry.uri, entry.thing);
      }
    }
    for (const uri of batch) if (!answered.has(uri)) unknown.add(uri);
  }
  return { views, unknown };
}

/**
 * Fetches the current thing for each distinct id (following a merge one
 * level). Ids the catalog does not return are absent from the map.
 *
 * @param {string[]} ids
 * @param {import("@singi-labs/using-sdk").UsesClient} client
 * @param {(message: string) => void} warn
 * @returns {Promise<Map<string, any>>}
 */
export async function fetchThings(ids, client, warn) {
  /** @type {Map<string, any>} */
  const things = new Map();
  for (const batch of chunk([...new Set(ids)], THING_BATCH)) {
    const res = await client.getThings(batch);
    if (!res.ok) {
      warn(`getThings: ${res.error}`);
      return things;
    }
    for (const t of res.value.things) things.set(t.id, t);
  }
  return things;
}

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
  if (parsed.protocol !== "https:" || parsed.hostname !== ICON_HOST) {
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
 * record stays unresolved. Never throws.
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
 *   warn?: (message: string) => void,
 * }} deps
 * @returns {Promise<R[]>}
 */
export async function resolveRecords(records, deps) {
  const warn = deps.warn ?? (() => {});
  const now = deps.now ?? (() => new Date());
  const prevByUri = new Map((deps.previous ?? []).map((r) => [r.uri, r]));

  /** @type {Map<string, any>} */
  let views = new Map();
  /** @type {Set<string>} */
  let unknown = new Set(records.map((r) => r.uri));
  /** @type {Map<string, any>} */
  let things = new Map();
  try {
    ({ views, unknown } = await lookupThings(records, deps.client, warn));
    const ids = [...views.values()].map((v) =>
      v.status === "merged" && v.mergedInto ? v.mergedInto : v.id,
    );
    things = await fetchThings(ids, deps.client, warn);
  } catch (err) {
    warn(`resolve: ${err instanceof Error ? err.message : String(err)}`);
    views = new Map();
    unknown = new Set(records.map((r) => r.uri));
  }

  /** @type {Map<string, ResolvedThing | null>} */
  const iconCache = new Map();
  const out = [];
  for (const record of records) {
    const { thing: _t, resolvedAt: _a, resolvedCid: _c, ...bare } = record;
    const prev = prevByUri.get(record.uri);
    const carried =
      prev?.thing && prev.resolvedCid === record.cid
        ? { thing: prev.thing, resolvedAt: prev.resolvedAt }
        : null;

    const view = views.get(record.uri);
    // A merged thing resolves to the thing it merged into; the fetched copy
    // wins over the lookup's, and falls back to it when getThings failed.
    const target = view
      ? (things.get(view.status === "merged" ? view.mergedInto : view.id) ??
        (view.status === "merged" ? undefined : view))
      : undefined;

    if (target && isApproved(target) && record.cid) {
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
    } else if ((unknown.has(record.uri) || (view && !target)) && carried) {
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
    const first = /** @type {any} */ (record.value.images)?.[0]?.image;
    const cid = first?.ref?.$link;
    const ext = PHOTO_TYPES[first?.mimeType];
    if (typeof cid !== "string" || !/^[a-z0-9]+$/i.test(cid) || !ext) {
      out.push(bare);
      continue;
    }
    const file = `records/${cid}.${ext}`;
    const path = join(ctx.dir, file);
    try {
      if (!existsSync(path)) {
        const url = new URL(`${ctx.pds}/xrpc/com.atproto.sync.getBlob`);
        url.searchParams.set("did", ctx.did);
        url.searchParams.set("cid", cid);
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
