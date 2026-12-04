#!/usr/bin/env node
// Refreshes src/data/teal-stats.json from Guido's fm.teal.feed.play records
// (his teal.fm scrobbles). The daily teal-stats workflow runs this and opens
// a data-only PR. A full scan is hundreds of listRecords pages, too slow for a
// page render, hence the snapshot.
//
// Fails closed: any fetch error, an empty result, or a total smaller than the
// committed one exits non-zero and leaves the file untouched (plays only ever
// accumulate, so shrinkage means a bad read).

import { readFile, writeFile } from "node:fs/promises";
import { aggregate, toPlay } from "./teal-aggregate.mjs";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const COLLECTION = "fm.teal.feed.play";
const FILE = new URL("../src/data/teal-stats.json", import.meta.url);
const MAX_PAGES = 2000; // 200k plays, a runaway guard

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
const plays = [];
let cursor;
let skipped = 0;
for (let page = 0; page < MAX_PAGES; page++) {
  const url = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
  url.searchParams.set("repo", DID);
  url.searchParams.set("collection", COLLECTION);
  url.searchParams.set("limit", "100");
  if (cursor) url.searchParams.set("cursor", cursor);
  const body = await getJson(url);
  for (const r of body.records ?? []) {
    const play = toPlay(r.value);
    if (play) plays.push(play);
    else skipped += 1;
  }
  cursor = body.cursor;
  if (!cursor || (body.records ?? []).length === 0) break;
  if (cursor && page === MAX_PAGES - 1) throw new Error("page cap reached");
}

const stats = aggregate(plays);
if (stats.totalPlays === 0) throw new Error("no plays found");

let previous = 0;
try {
  previous = JSON.parse(await readFile(FILE, "utf8")).totalPlays ?? 0;
} catch {
  // First run: no earlier snapshot to compare with.
}
if (stats.totalPlays < previous && !process.env.ALLOW_SHRINK) {
  throw new Error(
    `refusing to shrink: ${stats.totalPlays} plays now, ${previous} in the snapshot (set ALLOW_SHRINK=1 after deleting records on purpose)`,
  );
}

// asOf alone changes every day; skip the write so the workflow opens no PR on
// a day when nothing else moved.
let unchanged = false;
try {
  const old = JSON.parse(await readFile(FILE, "utf8"));
  unchanged =
    JSON.stringify({ ...old, asOf: "" }) ===
    JSON.stringify({ ...stats, asOf: "" });
} catch {
  // No earlier snapshot.
}
if (!unchanged) await writeFile(FILE, `${JSON.stringify(stats, null, 2)}\n`);
console.log(
  `teal-stats: ${stats.totalPlays} plays (${skipped} records skipped), ${stats.firstPlay} to ${stats.lastPlay}`,
);
