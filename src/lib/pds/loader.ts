/**
 * Shared build-time loader for slash pages built from Guido's AT Protocol
 * records: one collection in, validated records out.
 *
 * Failure modes are split on purpose:
 * - Schema mismatch (a record no longer matches the zod schema) throws and
 *   fails the build. That is a real break, usually an upstream lexicon change,
 *   and rendering a half-empty page with a green build would hide it.
 * - Outage (PDS or PLC unreachable, timeouts, 5xx, 429) is retried, then falls
 *   back to the last good copy in `.pds-cache/` with a loud warning, so a PDS
 *   hiccup never blocks an unrelated deploy. With no cached copy it throws.
 * - Shrink (a live read that comes back empty, or with less than half of a
 *   cached copy of at least 10 records) is treated like an outage: serve the
 *   cache, warn, leave the cache file alone. Records moved into a private
 *   space or a PDS problem look exactly like this, and accepting the read
 *   would publish an emptied page and overwrite the last good copy. Pass
 *   `allowShrink` or set ALLOW_SHRINK=1 for an intentional delete.
 *
 * The cache dir survives between builds through the local Netlify plugin in
 * netlify/plugins/pds-cache (and actions/cache in CI). Every successful live
 * load rewrites its cache file; a fallback is recorded in
 * `.pds-cache/fallbacks.json`, which that plugin turns into a deploy notice.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { z } from "astro/zod";
import {
  allowShrinkFromEnv,
  isSuspiciousShrink,
} from "../../../scripts/pds-shrink.mjs";

export const GUIDO_DID = "did:plc:45uheisi25szrjvjurfpritx";
/**
 * Guido's PDS host as of writing. Only a fallback for render-time reads when
 * the PLC directory can't be reached; the DID document is the source of truth.
 */
export const GUIDO_PDS_FALLBACK = "https://chaga.us-west.host.bsky.network";
const PLC_DIRECTORY = "https://plc.directory";
const PAGE_LIMIT = 100;
/** Hard stop against a cursor loop: 50 pages of 100 records. */
const MAX_PAGES = 50;

export interface PdsRecord<T> {
  uri: string;
  cid: string;
  rkey: string;
  value: T;
}

export interface LoadResult<T> {
  records: PdsRecord<T>[];
  /** "live" from the PDS, or "cache" when the PDS was unreachable or a
   * live read dropped suspiciously (see the shrink guard above). */
  source: "live" | "cache";
  /** When the records were fetched from the PDS (ISO 8601). */
  fetchedAt: string;
}

export interface LoadOptions<S extends z.ZodType> {
  /** Collection NSID, e.g. "dev.keytrace.claim". */
  collection: string;
  /** Schema for a record's `value`. Unknown extra keys should be allowed. */
  schema: S;
  did?: string;
  cacheDir?: string;
  fetchImpl?: typeof fetch;
  /** Attempts per request before treating the PDS as unreachable. */
  attempts?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
  /**
   * Only records created at or after this time (ISO 8601), judged by the
   * TID rkey, not the record's own createdAt (which can be backdated).
   * listRecords returns newest first, so paging stops at the first older
   * record: cheap reads of the recent end of a large collection.
   */
  since?: string;
  /** Stop after this many records (newest first). */
  limit?: number;
  /**
   * Accept a live read that dropped to zero or lost most of the cached
   * records (an intentional bulk delete). ALLOW_SHRINK=1 does the same for
   * every collection in the build.
   */
  allowShrink?: boolean;
}

const TID_CHARS = "234567abcdefghijklmnopqrstuvwxyz";

/** Creation time encoded in a TID record key, or null for other rkeys. */
export function tidToDate(rkey: string): Date | null {
  if (!/^[2-7a-j][2-7a-z]{12}$/.test(rkey)) return null;
  let n = 0n;
  for (const c of rkey) n = n * 32n + BigInt(TID_CHARS.indexOf(c));
  return new Date(Number(n >> 10n) / 1000);
}

/** A record failed validation. Never falls back to the cache. */
export class PdsSchemaError extends Error {
  override name = "PdsSchemaError";
}

/** The PDS answered, but not in a way a retry or the cache can fix (4xx). */
export class PdsRequestError extends Error {
  override name = "PdsRequestError";
}

/** Network failure, timeout, 5xx or 429: worth a retry, then the cache. */
class PdsOutageError extends Error {
  override name = "PdsOutageError";
}

interface CacheFile {
  did: string;
  collection: string;
  fetchedAt: string;
  records: PdsRecord<unknown>[];
}

/** The `.pds-cache/` dir (or PDS_CACHE_DIR), kept between builds. */
export const defaultCacheDir = () =>
  process.env.PDS_CACHE_DIR ?? path.join(process.cwd(), ".pds-cache");

/** One cache file per DID + collection, plus a suffix for partial reads. */
const cacheFileFor = (
  dir: string,
  did: string,
  collection: string,
  variant = "",
) =>
  path.join(
    dir,
    `${did.replaceAll(":", "_")}--${collection}${variant ? `--${variant}` : ""}.json`,
  );

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Ctx {
  fetchImpl: typeof fetch;
  attempts: number;
  retryDelayMs: number;
  timeoutMs: number;
}

async function getJson(url: string, ctx: Ctx): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= ctx.attempts; attempt++) {
    try {
      const res = await ctx.fetchImpl(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(ctx.timeoutMs),
      });
      if (res.ok) return await res.json();
      if (res.status >= 500 || res.status === 429) {
        throw new PdsOutageError(`${res.status} ${res.statusText} for ${url}`);
      }
      const body = await res.text().catch(() => "");
      throw new PdsRequestError(
        `${res.status} ${res.statusText} for ${url}: ${body.slice(0, 300)}`,
      );
    } catch (err) {
      if (err instanceof PdsRequestError) throw err;
      lastError = err;
      if (attempt < ctx.attempts) await sleep(ctx.retryDelayMs * attempt);
    }
  }
  const msg =
    lastError instanceof Error ? lastError.message : String(lastError);
  throw new PdsOutageError(`unreachable after ${ctx.attempts} tries: ${msg}`);
}

/** PDS endpoint from the DID document, so a PDS move needs no code change. */
async function fetchPdsEndpoint(did: string, ctx: Ctx): Promise<string> {
  if (!did.startsWith("did:plc:")) {
    throw new PdsRequestError(`only did:plc is supported, got ${did}`);
  }
  const doc = (await getJson(`${PLC_DIRECTORY}/${did}`, ctx)) as {
    service?: { id?: string; serviceEndpoint?: string }[];
  };
  const endpoint = doc.service?.find(
    (s) => s.id === "#atproto_pds",
  )?.serviceEndpoint;
  if (!endpoint) throw new PdsRequestError(`no PDS in DID doc of ${did}`);
  return endpoint.replace(/\/$/, "");
}

const pdsByDid = new Map<string, Promise<string>>();

/** Build-time lookup, memoized for the build. */
function resolvePdsWith(did: string, ctx: Ctx): Promise<string> {
  let p = pdsByDid.get(did);
  if (!p) {
    p = fetchPdsEndpoint(did, ctx);
    // A failed lookup must not stick for the rest of the build.
    p.catch(() => pdsByDid.delete(did));
    pdsByDid.set(did, p);
  }
  return p;
}

/** Render-time lookups: own memo, so they never share a build-time retry. */
const runtimePdsByDid = new Map<string, Promise<string>>();
/** DIDs whose PLC lookup failed recently, with when to try again. */
const plcRetryAt = new Map<string, number>();
/** How long a failed PLC lookup serves the fallback host before a retry. */
const PLC_RETRY_MS = 5 * 60_000;

export interface ResolvePdsOptions {
  fetchImpl?: typeof fetch;
  /** PLC lookup timeout (ms). Kept short: this runs during a render. */
  timeoutMs?: number;
  /**
   * Host to use when the PLC directory is unreachable. Defaults to
   * GUIDO_PDS_FALLBACK for GUIDO_DID; other DIDs throw without one.
   */
  fallback?: string;
}

/**
 * The PDS host of `did` (default: Guido's), for render-time reads in lib
 * modules (Bookhive, Grain, teal.fm). One PLC lookup with a short timeout,
 * cached for the life of the process. When PLC is unreachable it returns the
 * fallback host and retries PLC after a few minutes. Never throws for
 * GUIDO_DID.
 */
export async function resolvePds(
  did: string = GUIDO_DID,
  opts: ResolvePdsOptions = {},
): Promise<string> {
  const fallback =
    opts.fallback ?? (did === GUIDO_DID ? GUIDO_PDS_FALLBACK : undefined);
  const retryAt = plcRetryAt.get(did);
  if (fallback && retryAt !== undefined && Date.now() < retryAt) {
    return fallback;
  }
  let p = runtimePdsByDid.get(did);
  if (!p) {
    p = fetchPdsEndpoint(did, {
      fetchImpl: opts.fetchImpl ?? fetch,
      attempts: 1,
      retryDelayMs: 0,
      timeoutMs: opts.timeoutMs ?? 3000,
    });
    runtimePdsByDid.set(did, p);
  }
  try {
    const endpoint = await p;
    plcRetryAt.delete(did);
    return endpoint;
  } catch (err) {
    runtimePdsByDid.delete(did);
    if (!fallback) throw err;
    plcRetryAt.set(did, Date.now() + PLC_RETRY_MS);
    return fallback;
  }
}

interface ListRecordsPage {
  cursor?: string;
  records?: { uri: string; cid: string; value: unknown }[];
}

async function fetchAll(
  did: string,
  collection: string,
  ctx: Ctx,
  sinceMs?: number,
  limit?: number,
): Promise<PdsRecord<unknown>[]> {
  const pds = await resolvePdsWith(did, ctx);
  const out: PdsRecord<unknown>[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
    url.searchParams.set("repo", did);
    url.searchParams.set("collection", collection);
    url.searchParams.set("limit", String(PAGE_LIMIT));
    if (cursor) url.searchParams.set("cursor", cursor);
    const body = (await getJson(url.toString(), ctx)) as ListRecordsPage;
    if (!Array.isArray(body.records)) {
      throw new PdsSchemaError(
        `listRecords for ${collection} returned no records array`,
      );
    }
    for (const r of body.records) {
      const rkey = r.uri.split("/").pop() ?? "";
      if (sinceMs !== undefined) {
        const created = tidToDate(rkey);
        if (created && created.getTime() < sinceMs) return out;
      }
      out.push({ uri: r.uri, cid: r.cid, rkey, value: r.value });
      if (limit !== undefined && out.length >= limit) return out;
    }
    if (!body.cursor || body.records.length === 0) return out;
    cursor = body.cursor;
  }
  throw new PdsRequestError(
    `listRecords for ${collection}: more than ${MAX_PAGES} pages`,
  );
}

function validate<S extends z.ZodType>(
  collection: string,
  schema: S,
  records: PdsRecord<unknown>[],
  origin: string,
): PdsRecord<z.output<S>>[] {
  const problems: string[] = [];
  const valid: PdsRecord<z.output<S>>[] = [];
  for (const r of records) {
    const parsed = schema.safeParse(r.value);
    if (parsed.success) {
      valid.push({ ...r, value: parsed.data });
    } else {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
      problems.push(`  ${r.uri}\n    ${issues}`);
    }
  }
  if (problems.length > 0) {
    throw new PdsSchemaError(
      `${problems.length} ${collection} record(s) from ${origin} do not match the schema. ` +
        `Did the lexicon change? Update the schema in src/lib/ to match.\n${problems.join("\n")}`,
    );
  }
  return valid;
}

/** Atomic JSON write (temp file + rename), creating the dir if needed. */
export async function writeCache(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file);
}

/** A cached JSON file, or null when missing or unreadable. */
export async function readCache<T = CacheFile>(
  file: string,
): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export interface FallbackEntry {
  collection: string;
  fetchedAt: string;
  reason: string;
}

/**
 * Fallbacks of parallel loads are appended one at a time: each append reads,
 * extends and rewrites fallbacks.json, so overlapping appends would drop
 * entries.
 */
let fallbackWrites: Promise<void> = Promise.resolve();

/**
 * Log a fallback to `fallbacks.json` in the cache dir; the pds-cache Netlify
 * plugin turns it into a deploy notice.
 */
export function recordFallback(
  dir: string,
  entry: FallbackEntry,
): Promise<void> {
  const write = fallbackWrites.then(() => appendFallback(dir, entry));
  fallbackWrites = write.catch(() => {});
  return write;
}

async function appendFallback(dir: string, entry: FallbackEntry) {
  const file = path.join(dir, "fallbacks.json");
  let list: unknown[] = [];
  try {
    list = JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    // first fallback in this build
  }
  list.push(entry);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(list, null, 2));
}

type FallbackKind = "outage" | "shrink";

export interface WarnSource {
  /** Upper-case name for the log banner, e.g. "PDS" or "SIFA APPVIEW". */
  name: string;
  /** Replaces the default "The page shows the last good copy." line. */
  detail?: string;
}

/** A banner in the build log, plus a GitHub Actions warning annotation. */
export function warnLoudly(
  collection: string,
  fetchedAt: string,
  reason: string,
  kind: FallbackKind = "outage",
  source: WarnSource = { name: "PDS" },
) {
  const line = "!".repeat(72);
  const label = source.name;
  const [headline, title, advice] =
    kind === "shrink"
      ? [
          `${label} RECORDS DROPPED`,
          `${label} records dropped`,
          "If the records were removed on purpose, rebuild with ALLOW_SHRINK=1.",
        ]
      : [
          `${label} UNREACHABLE`,
          `${label} unreachable`,
          `Rebuild once the ${label} is back.`,
        ];
  const builtFrom = fetchedAt
    ? `cached data fetched ${fetchedAt}`
    : "built-in fallback data (no cached copy)";
  console.warn(
    `\n${line}\n` +
      `${headline}: ${collection} is built from ${builtFrom}.\n` +
      `Reason: ${reason}\n` +
      `${source.detail ?? "The page shows the last good copy."} ${advice}\n` +
      `${line}\n`,
  );
  if (process.env.GITHUB_ACTIONS) {
    console.log(
      `::warning title=${title}::${collection} built from ${fetchedAt ? `cache (${fetchedAt})` : "fallback data"}: ${reason}`,
    );
  }
}

const inFlight = new Map<string, Promise<LoadResult<unknown>>>();

/**
 * Load every record of one collection, validated against `schema`.
 * Calls for the same DID + collection share one fetch per build.
 */
export function loadCollection<S extends z.ZodType>(
  opts: LoadOptions<S>,
): Promise<LoadResult<z.output<S>>> {
  const did = opts.did ?? GUIDO_DID;
  const cacheDir = opts.cacheDir ?? defaultCacheDir();
  const key = `${cacheDir}|${did}|${opts.collection}|${opts.since ?? ""}|${opts.limit ?? ""}`;
  let p = inFlight.get(key);
  if (!p) {
    p = load({ ...opts, did, cacheDir });
    p.catch(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p as Promise<LoadResult<z.output<S>>>;
}

async function load<S extends z.ZodType>(
  opts: LoadOptions<S> & { did: string; cacheDir: string },
): Promise<LoadResult<z.output<S>>> {
  const { did, cacheDir, collection, schema } = opts;
  const ctx: Ctx = {
    fetchImpl: opts.fetchImpl ?? fetch,
    attempts: opts.attempts ?? 3,
    retryDelayMs: opts.retryDelayMs ?? 2000,
    timeoutMs: opts.timeoutMs ?? 15000,
  };
  const variant = [
    opts.since ? `since-${opts.since.replace(/[^0-9]/g, "")}` : "",
    opts.limit ? `limit-${opts.limit}` : "",
  ]
    .filter(Boolean)
    .join("-");
  const file = cacheFileFor(cacheDir, did, collection, variant);

  let raw: PdsRecord<unknown>[];
  try {
    raw = await fetchAll(
      did,
      collection,
      ctx,
      opts.since ? Date.parse(opts.since) : undefined,
      opts.limit,
    );
  } catch (err) {
    if (!(err instanceof PdsOutageError)) throw err;
    const cached = await readCache(file);
    if (!cached) {
      throw new Error(
        `PDS unreachable for ${collection} and no cached copy in ${cacheDir}: ${err.message}`,
      );
    }
    // The schema may have changed since the cache was written: validate again.
    const records = validate(collection, schema, cached.records, "the cache");
    warnLoudly(collection, cached.fetchedAt, err.message);
    await recordFallback(cacheDir, {
      collection,
      fetchedAt: cached.fetchedAt,
      reason: err.message,
    });
    return { records, source: "cache", fetchedAt: cached.fetchedAt };
  }

  const records = validate(collection, schema, raw, "the PDS");

  if (!opts.allowShrink && !allowShrinkFromEnv()) {
    const cached = await readCache(file);
    const before = cached?.records?.length ?? 0;
    if (cached && isSuspiciousShrink(before, raw.length)) {
      const reason =
        `live read returned ${raw.length} record(s), the cached copy has ${before}; ` +
        `kept the cached copy (ALLOW_SHRINK=1 accepts the drop)`;
      const cachedRecords = validate(
        collection,
        schema,
        cached.records,
        "the cache",
      );
      warnLoudly(collection, cached.fetchedAt, reason, "shrink");
      await recordFallback(cacheDir, {
        collection,
        fetchedAt: cached.fetchedAt,
        reason,
      });
      return {
        records: cachedRecords,
        source: "cache",
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  const fetchedAt = new Date().toISOString();
  await writeCache(file, { did, collection, fetchedAt, records: raw });
  return { records, source: "live", fetchedAt };
}

/** Test hook: forget memoized DID and collection lookups. */
export function resetPdsLoaderForTests(): void {
  pdsByDid.clear();
  runtimePdsByDid.clear();
  plcRetryAt.clear();
  inFlight.clear();
  fallbackWrites = Promise.resolve();
}
