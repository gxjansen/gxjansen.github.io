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
import { GUIDO_DID, listRecords, resolvePds } from "./lib/atproto.mjs";

const FILE = new URL("../src/data/pds-fingerprints.json", import.meta.url);
const MAX_PAGES = 50;

async function fingerprint(pds, collection, since) {
  const records = await listRecords(GUIDO_DID, collection, {
    pds,
    since,
    maxPages: MAX_PAGES,
    timeoutMs: 15000,
  });
  const pairs = records.map((r) => `${r.uri} ${r.cid}`).sort();
  return {
    ...(since ? { since } : {}),
    records: pairs.length,
    sha256: createHash("sha256").update(pairs.join("\n")).digest("hex"),
  };
}

const current = JSON.parse(await readFile(FILE, "utf8"));
const pds = await resolvePds(GUIDO_DID, { timeoutMs: 15000 });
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
