// Pure helpers for scripts/snapshot-uses.mjs: ordering, validation and the
// shrink guard. Kept free of network access so the tests can import them.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Lexicons, jsonToLex } from "@atproto/lexicon";

/**
 * @typedef {{ uri: string, value: Record<string, unknown> }} SnapshotRecord
 * @typedef {{ did: string, items: SnapshotRecord[], profile: SnapshotRecord | null }} UsesSnapshot
 */

const LEX_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "lexicons",
  "is",
  "using",
);
const lexDocs = ["item", "defs", "profile"].map((n) =>
  JSON.parse(readFileSync(join(LEX_DIR, `${n}.json`), "utf-8")),
);
const lexicons = new Lexicons(lexDocs);
const itemDoc = lexDocs.find((d) => d.id === "is.using.item");
if (!itemDoc)
  throw new Error("is.using.item lexicon missing from scripts/lexicons");

/**
 * Open sets in the lexicon: a value is known when it is listed in the field's
 * knownValues. For contexts the list sits on the array items.
 * @type {{ field: string, known: Set<string>, array: boolean }[]}
 */
const TOKEN_FIELDS = (() => {
  const props = itemDoc.defs.main.record.properties;
  return ["status", "kind", "area", "contexts", "droppedReason"].map(
    (field) => {
      const array = props[field].type === "array";
      const known = (array ? props[field].items : props[field]).knownValues;
      return { field, known: new Set(known), array };
    },
  );
})();

/**
 * A record whose owner names it only loosely (`detail`: the product line or
 * just brand and kind) must not carry a model, identifiers or a product
 * match. Any `detail` value counts, known token or not: the set is open, and
 * dropping too much is the safe way to fail.
 * @param {Record<string, unknown>} value
 */
export const isVague = (value) => value.detail !== undefined;

/**
 * The record value as it may be written to the public snapshot: for a vague
 * record, `model` and `identifiers` are removed from the item and `model`
 * and `identifiers` from every `includes` part. `detail` itself stays.
 * Other records are returned unchanged.
 * @template {Record<string, unknown>} V
 * @param {V} value
 * @returns {V}
 */
export function redactVague(value) {
  if (!isVague(value)) return value;
  const { model: _m, identifiers: _i, ...rest } = value;
  if (!Array.isArray(rest.includes)) return /** @type {V} */ (rest);
  return /** @type {V} */ ({
    ...rest,
    includes: rest.includes.map((part) => {
      if (typeof part !== "object" || part === null) return part;
      const { model: _pm, identifiers: _pi, ...kept } = part;
      return kept;
    }),
  });
}

/** @param {string} uri */
const rkeyOf = (uri) => uri.split("/").pop() ?? "";

/**
 * Records sorted by rkey ascending.
 * @template {{ uri: string }} T
 * @param {T[]} records
 * @returns {T[]}
 */
export function sortByRkey(records) {
  return [...records].sort((a, b) => {
    const x = rkeyOf(a.uri);
    const y = rkeyOf(b.uri);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/**
 * One message per problem: lexicon errors and unknown tokens, each naming the
 * record uri.
 * @param {UsesSnapshot} snapshot
 * @returns {string[]}
 */
export function validateSnapshot(snapshot) {
  /** @type {string[]} */
  const messages = [];
  /**
   * @param {string} nsid
   * @param {SnapshotRecord} rec
   */
  const check = (nsid, rec) => {
    try {
      // Records are stored in JSON form ({ $type: "blob", ref: { $link } });
      // the lexicon validator expects the lex form (BlobRef).
      lexicons.assertValidRecord(
        nsid,
        jsonToLex(/** @type {never} */ (rec.value)),
      );
    } catch (err) {
      messages.push(
        `${rec.uri}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };
  for (const rec of snapshot.items) {
    check("is.using.item", rec);
    for (const { field, known, array } of TOKEN_FIELDS) {
      const v = rec.value[field];
      if (v === undefined) continue;
      const values = array ? (Array.isArray(v) ? v : []) : [v];
      for (const t of values) {
        if (typeof t === "string" && !known.has(t)) {
          messages.push(
            `${rec.uri}: unknown ${field} token ${JSON.stringify(t)}`,
          );
        }
      }
    }
  }
  if (snapshot.profile) check("is.using.profile", snapshot.profile);
  return messages;
}

/**
 * @param {{ items: unknown[], profile?: unknown }} prev
 * @param {{ items: unknown[], profile?: unknown }} next
 * @returns {string | null}
 */
export function shrinkError(prev, next) {
  if (prev.profile && !next.profile) {
    return "the is.using.profile record is gone; refusing (pass --allow-shrink after checking).";
  }
  if (next.items.length < prev.items.length) {
    return `items shrank from ${prev.items.length} to ${next.items.length}; refusing (pass --allow-shrink after checking).`;
  }
  return null;
}
