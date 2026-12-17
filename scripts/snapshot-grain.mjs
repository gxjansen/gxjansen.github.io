#!/usr/bin/env node
// Refreshes src/data/grain-latest.json: the newest Grain galleries by their own
// createdAt, for the /now photos card and the homepage feed. Run daily by the
// events snapshot workflow.
//
// Why a snapshot: the archive holds thousands of galleries imported in bulk,
// each backdated to its original Instagram post. Record keys reflect import
// order, not post date, so the newest galleries by date are scattered across
// the whole collection. A full scan is ~35 listRecords pages, too slow for a
// render. At render time src/lib/grainPhotos.ts merges this list with the
// newest page of records, which covers galleries posted since the last run.
//
// Fails closed: any fetch error or an empty result exits non-zero and leaves
// the file untouched.

import { writeFile } from "node:fs/promises";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const COLLECTION = "social.grain.gallery";
const FILE = new URL("../src/data/grain-latest.json", import.meta.url);
const KEEP = 40;
const MAX_PAGES = 500; // 50k galleries, a runaway guard

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`${res.status} ${res.statusText}`);
      }
      if (!res.ok)
        throw new Error(`${res.status} ${res.statusText} for ${url}`);
      return await res.json();
    } catch (err) {
      if (attempt >= 5) throw err;
      await sleep(1000 * attempt);
    }
  }
}

async function pdsFor(did) {
  const doc = await getJson(`https://plc.directory/${did}`);
  const svc = doc.service?.find((s) => s.id === "#atproto_pds");
  if (!svc?.serviceEndpoint) throw new Error(`no PDS for ${did}`);
  return svc.serviceEndpoint.replace(/\/$/, "");
}

const pds = await pdsFor(DID);
const galleries = [];
let cursor;
for (let page = 0; page < MAX_PAGES; page++) {
  const url = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
  url.searchParams.set("repo", DID);
  url.searchParams.set("collection", COLLECTION);
  url.searchParams.set("limit", "100");
  if (cursor) url.searchParams.set("cursor", cursor);
  const data = await getJson(url);
  for (const r of data.records ?? []) {
    const createdAt = r.value?.createdAt;
    if (typeof createdAt === "string" && !Number.isNaN(Date.parse(createdAt))) {
      galleries.push({ uri: r.uri, createdAt });
    }
  }
  cursor = data.cursor;
  if (!cursor || !data.records?.length) break;
}

if (!galleries.length) {
  console.error("No galleries read; leaving the snapshot untouched.");
  process.exit(1);
}

const newest = galleries
  .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  .slice(0, KEEP);

await writeFile(FILE, `${JSON.stringify({ galleries: newest }, null, 2)}\n`);
console.log(
  `Read ${galleries.length} galleries; kept the newest ${newest.length}.`,
);
