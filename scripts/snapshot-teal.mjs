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
import { GUIDO_DID, listRecords } from "./lib/atproto.mjs";

const COLLECTION = "fm.teal.feed.play";
const FILE = new URL("../src/data/teal-stats.json", import.meta.url);
const MAX_PAGES = 2000; // 200k plays, a runaway guard

const plays = [];
let skipped = 0;
for (const r of await listRecords(GUIDO_DID, COLLECTION, {
  maxPages: MAX_PAGES,
})) {
  const play = toPlay(r.value);
  if (play) plays.push(play);
  else skipped += 1;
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
