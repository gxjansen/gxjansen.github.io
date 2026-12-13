/**
 * Derives the /uses data from the committed PDS snapshot
 * (uses.snapshot.json, refreshed by scripts/snapshot-uses.mjs) and the
 * site-only overrides (uses-overrides.ts). Pure functions: the build reads
 * the snapshot, never the network.
 */
import type { UsesItem, UsesPart, UsesReplacement, UsesTrait } from "./uses";
import type {
  SnapshotRecord,
  UsesSnapshot,
} from "../../scripts/uses-snapshot-lib.mjs";

export type { SnapshotRecord, UsesSnapshot };

/** Site-only fields the records cannot hold, keyed by the item's AT-URI. */
export interface UsesOverride {
  traits?: UsesTrait[];
  icon?: string;
  photo?: string;
}

type Obj = Record<string, unknown>;

/**
 * "is.using.defs#droppedWornOut" -> "wornOut". Strips the defs prefix and the
 * field prefix, then lower-cases the first letter.
 */
const short = (token: unknown, prefix: string): string => {
  const name = String(token).replace(/^is\.using\.defs#/, "");
  const rest = name.startsWith(prefix) ? name.slice(prefix.length) : name;
  return rest.charAt(0).toLowerCase() + rest.slice(1);
};

/** Copies the listed keys that are present on `source`. */
const pick = (source: Obj, keys: readonly string[]): Obj => {
  const out: Obj = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
};

const PLAIN_FIELDS = [
  "name",
  "usedAs",
  "url",
  "brand",
  "model",
  "category",
  "defaultFor",
  "reason",
  "downside",
  "startedAt",
  "endedAt",
  "storyUrl",
] as const;

const mapItem = (
  record: SnapshotRecord,
  override: UsesOverride | undefined,
) => {
  const v = record.value as Obj;
  const out: Obj = { ...pick(v, PLAIN_FIELDS) };
  out.status = short(v.status, "status");
  if (v.kind !== undefined) out.kind = short(v.kind, "kind");
  if (v.area !== undefined) out.area = short(v.area, "area");
  if (v.droppedReason !== undefined) {
    out.droppedReason = short(v.droppedReason, "dropped");
  }
  if (v.contexts !== undefined) {
    out.contexts = (v.contexts as unknown[]).map((c) => short(c, "context"));
  }
  if (v.includes !== undefined) {
    out.includes = (v.includes as Obj[]).map(
      (p) =>
        pick(p, [
          "name",
          "brand",
          "model",
          "url",
          "defaultFor",
        ]) as unknown as UsesPart,
    );
  }
  if (v.replaces !== undefined) {
    out.replaces = (v.replaces as Obj[]).map(
      (r) => pick(r, ["name", "url"]) as unknown as UsesReplacement,
    );
  }
  if (override?.traits !== undefined) out.traits = override.traits;
  if (override?.icon !== undefined) out.icon = override.icon;
  if (override?.photo !== undefined) out.photo = override.photo;
  return out as unknown as UsesItem;
};

/** Items in record (rkey) order, which is the order the page shows them in. */
export function deriveItems(
  snapshot: UsesSnapshot,
  overrides: Record<string, UsesOverride>,
): UsesItem[] {
  return snapshot.items.map((record) => mapItem(record, overrides[record.uri]));
}

/**
 * Names of the profile's featured items, in profile order. Skips AT-URIs that
 * are not an item of this snapshot, items that are not current (using or
 * trying, the only ones /uses can show as tiles) and items without a photo.
 */
export function deriveFeatured(
  snapshot: UsesSnapshot,
  items: UsesItem[],
): string[] {
  const featured = snapshot.profile?.value.featured;
  if (!Array.isArray(featured)) return [];
  const byUri = new Map(snapshot.items.map((r, i) => [r.uri, items[i]]));
  const names: string[] = [];
  for (const uri of featured as string[]) {
    const item = byUri.get(uri);
    const current = item?.status === "using" || item?.status === "trying";
    if (item?.photo && current) names.push(item.name);
  }
  return names;
}

/**
 * Order of the slots on /defaults: the profile's `defaultSlotOrder`, else the
 * slots in first-seen order per item (its own `defaultFor`, then its parts'),
 * followed by the plain defaults' slots not seen yet.
 */
export function deriveDefaultSlots(
  snapshot: UsesSnapshot,
  items: UsesItem[],
  plainSlots: string[] = [],
): string[] {
  const order = snapshot.profile?.value.defaultSlotOrder;
  if (Array.isArray(order)) return order as string[];
  const seen = new Map<string, string>();
  const add = (slots: string[] | undefined) => {
    for (const slot of slots ?? []) {
      const key = slot.trim().toLowerCase();
      if (!seen.has(key)) seen.set(key, slot);
    }
  };
  for (const item of items) {
    add(item.defaultFor);
    for (const part of item.includes ?? []) add(part.defaultFor);
  }
  add(plainSlots);
  return [...seen.values()];
}
