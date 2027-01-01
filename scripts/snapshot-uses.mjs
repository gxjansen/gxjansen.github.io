#!/usr/bin/env node
// Refresh src/data/uses.snapshot.json from Guido's is.using records.
//
// Same model as snapshot-events.mjs: this script is the only network step,
// run by the scheduled snapshot workflow, and the committed snapshot is the
// build input. Reads is.using.item (all) and is.using.profile/self.
//
// Fails closed: a fetch error, an invalid record (lexicon error or a token
// outside the lexicon's knownValues) or a shrinking item count exits non-zero
// and leaves the snapshot untouched. --allow-shrink bypasses only the shrink
// guard.
//
// After that, an optional resolve step (scripts/uses-resolve-lib.mjs) asks
// uses.at for the catalog thing of each item and copies icons and record
// photos into src/assets/images/uses/. It never fails the run: when uses.at
// is down, items keep their previous resolution while their record cid is
// unchanged, and the rest stay unresolved.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createUsesClient } from "@singi-labs/using-sdk";
import {
  sortByRkey,
  validateSnapshot,
  shrinkError,
  redactVague,
} from "./uses-snapshot-lib.mjs";
import { resolveRecords, downloadPhotos } from "./uses-resolve-lib.mjs";
import {
  GUIDO_DID,
  getRecord,
  isRecordNotFound,
  listRecords,
  resolvePds,
} from "./lib/atproto.mjs";

const DID = GUIDO_DID;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "src/data/uses.snapshot.json");
const ASSETS = join(ROOT, "src/assets/images/uses");

// Record JSON can carry raw control characters; parse leniently.
const listAll = (did, collection) =>
  listRecords(did, collection, { lenient: true });

// A missing profile is a normal state (null); every other failure is fatal.
async function getProfile(did) {
  try {
    return await getRecord(did, "is.using.profile", "self", { lenient: true });
  } catch (err) {
    if (isRecordNotFound(err)) return null;
    throw err;
  }
}

// A record with `detail` set never leaves here with a model or identifiers.
const slim = (records) =>
  records.map((r) => ({ uri: r.uri, cid: r.cid, value: redactVague(r.value) }));

const items = await listAll(DID, "is.using.item");
const profileRec = await getProfile(DID);

const snapshot = {
  did: DID,
  items: sortByRkey(slim(items)),
  profile: profileRec ? slim([profileRec])[0] : null,
};

const problems = validateSnapshot(snapshot);
if (problems.length) {
  console.error(`Invalid records:\n${problems.join("\n")}`);
  process.exit(1);
}

if (existsSync(OUT) && !process.argv.includes("--allow-shrink")) {
  const message = shrinkError(JSON.parse(readFileSync(OUT, "utf-8")), snapshot);
  if (message) {
    console.error(message);
    process.exit(1);
  }
}

const previous = existsSync(OUT)
  ? JSON.parse(readFileSync(OUT, "utf-8"))
  : null;
const warn = (message) => console.warn(`resolve: ${message}`);
snapshot.items = await resolveRecords(snapshot.items, {
  previous: previous?.items,
  client: createUsesClient(
    process.env.USES_AT_BASE_URL
      ? { baseUrl: process.env.USES_AT_BASE_URL }
      : {},
  ),
  fetch,
  iconDir: join(ASSETS, "things"),
  warn,
});
snapshot.items = await downloadPhotos(snapshot.items, {
  did: DID,
  pds: await resolvePds(DID),
  dir: ASSETS,
  fetch,
  warn,
});

writeFileSync(OUT, JSON.stringify(snapshot, null, 2) + "\n");
const resolved = snapshot.items.filter((r) => r.thing).length;
console.log(
  `snapshot: ${snapshot.items.length} items (${resolved} resolved on uses.at), profile ${snapshot.profile ? "yes" : "no"}`,
);
