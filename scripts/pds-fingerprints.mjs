#!/usr/bin/env node
// Fingerprints of the PDS collections that pages load at build time
// (src/lib/pds/loader.ts: /verify, /domains, /pfp). The daily events-snapshot
// workflow runs this next to snapshot-events.mjs; when a fingerprint changes,
// its data-only PR carries the new src/data/pds-fingerprints.json, and the
// merge deploys the site. No change, no PR, no build.
//
// A fingerprint is a SHA-256 over the sorted "uri cid" pairs of a collection,
// so any created, edited or deleted record changes it. The collections are the
// keys of the JSON file itself; a unit test checks the loader's collections
// are all in it. Any fetch error exits non-zero and leaves the file untouched.
//
// An entry with a `since` (ISO 8601) only covers records created after it,
// judged by the TID rkey. listRecords is newest first, so paging stops at the
// first older record: /pfp only reads the recent end of the large Grain
// collections (src/lib/pfp.ts).
//
// A record count that drops to zero, or by more than half, keeps the old
// entry and prints a GitHub warning annotation instead (scripts/pds-shrink.mjs):
// an empty read is usually a visibility or PDS problem, and publishing it would
// deploy an emptied page. It never exits non-zero for this, so the events
// refresh in the same job still runs. ALLOW_SHRINK=1 accepts the drop.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { allowShrinkFromEnv, guardFingerprints } from "./pds-shrink.mjs";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const FILE = new URL("../src/data/pds-fingerprints.json", import.meta.url);

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

async function pdsFor(did) {
  const doc = await getJson(`https://plc.directory/${did}`);
  const svc = doc.service?.find((s) => s.id === "#atproto_pds");
  if (!svc?.serviceEndpoint) throw new Error(`no PDS for ${did}`);
  return svc.serviceEndpoint.replace(/\/$/, "");
}

const TID_CHARS = "234567abcdefghijklmnopqrstuvwxyz";

/** Creation time (ms) encoded in a TID rkey, or null for other rkeys. */
function tidMs(rkey) {
  if (!/^[2-7a-j][2-7a-z]{12}$/.test(rkey)) return null;
  let n = 0n;
  for (const c of rkey) n = n * 32n + BigInt(TID_CHARS.indexOf(c));
  return Number(n >> 10n) / 1000;
}

async function fingerprint(pds, collection, since) {
  const sinceMs = since ? Date.parse(since) : undefined;
  const pairs = [];
  let cursor;
  for (let page = 0; page < 50; page++) {
    const url = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
    url.searchParams.set("repo", DID);
    url.searchParams.set("collection", collection);
    url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set("cursor", cursor);
    const body = await getJson(url);
    let done = false;
    for (const r of body.records ?? []) {
      const created =
        sinceMs === undefined ? null : tidMs(r.uri.split("/").pop());
      if (created !== null && created < sinceMs) {
        done = true;
        break;
      }
      pairs.push(`${r.uri} ${r.cid}`);
    }
    if (done || !body.cursor || !body.records?.length) {
      pairs.sort();
      return {
        ...(since ? { since } : {}),
        records: pairs.length,
        sha256: createHash("sha256").update(pairs.join("\n")).digest("hex"),
      };
    }
    cursor = body.cursor;
  }
  throw new Error(`${collection}: more than 50 pages`);
}

const current = JSON.parse(await readFile(FILE, "utf8"));
const pds = await pdsFor(DID);
const fresh = {};
for (const collection of Object.keys(current).sort()) {
  fresh[collection] = await fingerprint(
    pds,
    collection,
    current[collection].since,
  );
}
const { fingerprints: next, warnings } = guardFingerprints(current, fresh, {
  allowShrink: allowShrinkFromEnv(),
});
await writeFile(FILE, JSON.stringify(next, null, 2) + "\n");
for (const [c, f] of Object.entries(next)) {
  const changed = current[c]?.sha256 !== f.sha256 ? " (changed)" : "";
  console.log(`${c}: ${f.records} records${changed}`);
}
for (const w of warnings) {
  console.log(`::warning title=PDS records dropped::${w}`);
}
