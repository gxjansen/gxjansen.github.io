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
import { GUIDO_DID, listRecords } from "./lib/atproto.mjs";

const COLLECTION = "social.grain.gallery";
const FILE = new URL("../src/data/grain-latest.json", import.meta.url);
const KEEP = 40;
const MAX_PAGES = 500; // 50k galleries, a runaway guard

const galleries = [];
for (const r of await listRecords(GUIDO_DID, COLLECTION, {
  maxPages: MAX_PAGES,
  onPageCap: "warn",
})) {
  const createdAt = r.value?.createdAt;
  if (typeof createdAt === "string" && !Number.isNaN(Date.parse(createdAt))) {
    galleries.push({ uri: r.uri, createdAt });
  }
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
