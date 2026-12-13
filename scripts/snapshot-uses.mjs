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
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sortByRkey, validateSnapshot, shrinkError } from "./uses-snapshot-lib.mjs";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "src/data/uses.snapshot.json");

const pdsCache = new Map();
async function resolvePds(did) {
  if (pdsCache.has(did)) return pdsCache.get(did);
  const url = did.startsWith("did:web:")
    ? `https://${did.slice(8)}/.well-known/did.json`
    : `https://plc.directory/${did}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`resolve ${did}: ${res.status}`);
  const doc = await res.json();
  const svc = doc.service?.find((s) => s.id === "#atproto_pds" || s.id.endsWith("#atproto_pds"));
  if (!svc) throw new Error(`no PDS for ${did}`);
  pdsCache.set(did, svc.serviceEndpoint);
  return svc.serviceEndpoint;
}

// Record JSON can carry raw control characters; parse leniently.
async function getJson(url) {
  const res = await fetch(url);
  const text = await res.text();
  if (!res.ok) throw new Error(`${url}: ${res.status} ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " "));
  }
}

async function listAll(did, collection) {
  const pds = await resolvePds(did);
  const out = [];
  let cursor;
  do {
    const u = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
    u.searchParams.set("repo", did);
    u.searchParams.set("collection", collection);
    u.searchParams.set("limit", "100");
    if (cursor) u.searchParams.set("cursor", cursor);
    const body = await getJson(u);
    out.push(...body.records);
    cursor = body.records.length ? body.cursor : undefined;
  } while (cursor);
  return out;
}

// A missing profile is a normal state (null); every other failure is fatal.
async function getProfile(did) {
  const pds = await resolvePds(did);
  const url = `${pds}/xrpc/com.atproto.repo.getRecord?repo=${did}&collection=is.using.profile&rkey=self`;
  const res = await fetch(url);
  const text = await res.text();
  if (res.status === 400) {
    let error;
    try {
      error = JSON.parse(text).error;
    } catch {
      /* not JSON: treated as a failure below */
    }
    if (error === "RecordNotFound") return null;
  }
  if (!res.ok) throw new Error(`${url}: ${res.status} ${text.slice(0, 200)}`);
  return JSON.parse(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " "));
}

const slim = (records) => records.map((r) => ({ uri: r.uri, value: r.value }));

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

writeFileSync(OUT, JSON.stringify(snapshot, null, 2) + "\n");
console.log(`snapshot: ${snapshot.items.length} items, profile ${snapshot.profile ? "yes" : "no"}`);
