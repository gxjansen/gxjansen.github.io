// Shared AT Protocol read client for the snapshot scripts
// (snapshot-events, snapshot-uses, snapshot-grain, snapshot-teal,
// pds-fingerprints, bluesky-autolink) and the error classification used by
// standard-site-publish. Plain Node, no npm imports: the snapshot workflow
// runs some of these scripts without `npm ci`.
//
// Every request has a timeout. Transient failures (network errors, timeouts,
// 5xx, 429, 408) are retried with a linear backoff; any other 4xx fails at
// once, since asking again gets the same answer. listRecords has a page cap,
// so a runaway cursor can't keep a job busy until the workflow times out.

/** Guido's DID: the repo every snapshot reads from. */
export const GUIDO_DID = "did:plc:45uheisi25szrjvjurfpritx";

const PLC_DIRECTORY = "https://plc.directory";

/** A non-2xx HTTP response. `status` drives isTransient. */
export class HttpError extends Error {
  constructor(url, status, statusText, body = "") {
    super(`${status} ${statusText} for ${url}: ${body.slice(0, 200)}`.trim());
    this.name = "HttpError";
    this.url = url;
    this.status = status;
    this.body = body;
  }
}

const NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);

function isNetworkError(err) {
  for (let e = err, depth = 0; e && depth < 5; e = e.cause, depth++) {
    if (e.name === "AbortError" || e.name === "TimeoutError") return true;
    if (
      typeof e.code === "string" &&
      (NETWORK_CODES.has(e.code) || e.code.startsWith("UND_ERR"))
    ) {
      return true;
    }
    // undici: TypeError("fetch failed") with the socket error as `cause`.
    if (e.name === "TypeError" && /fetch failed|network/i.test(e.message)) {
      return true;
    }
  }
  return false;
}

/**
 * True when asking again later may succeed: no HTTP response at all (network
 * error, timeout, or an XRPC client error whose status is below 100: its
 * Unknown and InvalidResponse codes), a 5xx, 429 or 408. A plain error without
 * a status (a bug in the calling code) is not transient.
 */
export function isTransient(err) {
  const status = err?.status;
  if (typeof status === "number") {
    if (status < 100) return true;
    return status >= 500 || status === 429 || status === 408;
  }
  return isNetworkError(err);
}

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;

/**
 * JSON.parse that, when `lenient`, retries with raw control characters
 * replaced by spaces: some record JSON carries them unescaped.
 */
export function parseJson(text, lenient = false) {
  try {
    return JSON.parse(text);
  } catch (err) {
    if (!lenient) throw err;
    return JSON.parse(text.replace(CONTROL_CHARS, " "));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET a JSON document. Retries transient failures `retries` times, waiting
 * backoffMs, 2 x backoffMs, ... between attempts. Throws HttpError for a
 * non-2xx response.
 *
 * @param {string | URL} url
 * @param {{ timeoutMs?: number, retries?: number, backoffMs?: number, lenient?: boolean }} [options]
 */
export async function getJson(
  url,
  { timeoutMs = 20_000, retries = 4, backoffMs = 1000, lenient = false } = {},
) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      const text = await res.text();
      if (!res.ok) {
        throw new HttpError(String(url), res.status, res.statusText, text);
      }
      return parseJson(text, lenient);
    } catch (err) {
      if (attempt >= retries || !isTransient(err)) throw err;
      await sleep(backoffMs * (attempt + 1));
    }
  }
}

/** The DID document URL for a did:plc or did:web. */
export function didDocumentUrl(did) {
  if (did.startsWith("did:plc:")) return `${PLC_DIRECTORY}/${did}`;
  if (did.startsWith("did:web:")) {
    const [host, ...path] = did.slice(8).split(":").map(decodeURIComponent);
    return path.length
      ? `https://${host}/${path.join("/")}/did.json`
      : `https://${host}/.well-known/did.json`;
  }
  throw new Error(`unsupported DID method: ${did}`);
}

const pdsCache = new Map();

/**
 * The PDS endpoint (no trailing slash) in a DID's document. Cached per DID
 * for the life of the process; a failed lookup is not cached.
 */
export function resolvePds(did, options) {
  let pending = pdsCache.get(did);
  if (!pending) {
    pending = (async () => {
      const doc = await getJson(didDocumentUrl(did), options);
      const svc = doc.service?.find(
        (s) => s.id === "#atproto_pds" || s.id?.endsWith("#atproto_pds"),
      );
      if (!svc?.serviceEndpoint) throw new Error(`no PDS for ${did}`);
      return String(svc.serviceEndpoint).replace(/\/+$/, "");
    })();
    pdsCache.set(did, pending);
    pending.catch(() => pdsCache.delete(did));
  }
  return pending;
}

const TID_CHARS = "234567abcdefghijklmnopqrstuvwxyz";

/** Creation time (ms) encoded in a TID rkey, or null for other rkeys. */
export function tidMs(rkey) {
  if (!/^[2-7a-j][2-7a-z]{12}$/.test(rkey)) return null;
  let n = 0n;
  for (const c of rkey) n = n * 32n + BigInt(TID_CHARS.indexOf(c));
  return Number(n >> 10n) / 1000;
}

/**
 * Every record of a collection, in listRecords order (newest first).
 *
 * - `maxPages` caps the number of requests. When the cap is hit with a cursor
 *   left, `onPageCap: "throw"` (the default) fails, `"warn"` logs and returns
 *   what was read.
 * - `since` (ISO 8601 or ms) stops at the first record whose TID rkey is
 *   older. Records without a TID rkey are kept.
 * - `stopWhen(record)` stops before the first record it returns true for.
 * - `pds` skips the DID lookup.
 * The remaining options go to getJson.
 *
 * @param {string} did
 * @param {string} collection
 * @param {{ maxPages?: number, onPageCap?: "throw" | "warn", since?: string | number, stopWhen?: (record: any) => boolean, pds?: string, limit?: number, timeoutMs?: number, retries?: number, backoffMs?: number, lenient?: boolean }} [options]
 */
export async function listRecords(
  did,
  collection,
  {
    maxPages = 100,
    onPageCap = "throw",
    since,
    stopWhen,
    pds,
    limit = 100,
    ...fetchOptions
  } = {},
) {
  const base = pds ?? (await resolvePds(did, fetchOptions));
  const sinceMs =
    since === undefined
      ? undefined
      : typeof since === "number"
        ? since
        : Date.parse(since);
  const tooOld = (r) => {
    if (sinceMs === undefined) return false;
    const created = tidMs(String(r.uri).split("/").pop());
    return created !== null && created < sinceMs;
  };

  const records = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(`${base}/xrpc/com.atproto.repo.listRecords`);
    url.searchParams.set("repo", did);
    url.searchParams.set("collection", collection);
    url.searchParams.set("limit", String(limit));
    if (cursor) url.searchParams.set("cursor", cursor);
    const body = await getJson(url, fetchOptions);
    const batch = body.records ?? [];
    for (const r of batch) {
      if (tooOld(r) || stopWhen?.(r)) return records;
      records.push(r);
    }
    if (!body.cursor || batch.length === 0) return records;
    cursor = body.cursor;
  }
  const message = `${collection}: more than ${maxPages} pages`;
  if (onPageCap === "warn") {
    console.warn(`${message}; keeping the first ${records.length} records`);
    return records;
  }
  throw new Error(message);
}

/**
 * One record. A missing record is an HttpError with status 400 and
 * `error: "RecordNotFound"` in its body (see isRecordNotFound).
 */
export async function getRecord(did, collection, rkey, options = {}) {
  const { pds, ...fetchOptions } = options;
  const base = pds ?? (await resolvePds(did, fetchOptions));
  const url = new URL(`${base}/xrpc/com.atproto.repo.getRecord`);
  url.searchParams.set("repo", did);
  url.searchParams.set("collection", collection);
  url.searchParams.set("rkey", rkey);
  return getJson(url, fetchOptions);
}

/** True for getRecord's "no such record" answer. */
export function isRecordNotFound(err) {
  if (err?.status !== 400 || typeof err.body !== "string") return false;
  try {
    return JSON.parse(err.body).error === "RecordNotFound";
  } catch {
    return false;
  }
}
