/**
 * Derives the /uses data from the committed PDS snapshot
 * (uses.snapshot.json, refreshed by scripts/snapshot-uses.mjs) and the
 * site-only overrides (uses-overrides.ts). Pure functions: the build reads
 * the snapshot, never the network.
 */
import type {
  UsesDefault,
  UsesItem,
  UsesPart,
  UsesReplacement,
  UsesTrait,
} from "./uses";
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
  defaultName?: string;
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
  "reason",
  "downside",
  "startedAt",
  "endedAt",
  "storyUrl",
] as const;

/**
 * The owner names a record with `detail` loosely (product line, or brand and
 * kind only), so it shows no brand or model, no part models and no catalog
 * match. Any `detail` value counts: the set is open. Mirrors `isVague` in
 * scripts/uses-snapshot-lib.mjs, which this file cannot import because
 * uses.ts is also loaded by plain Node.
 */
const isVague = (v: Obj): boolean => v.detail !== undefined;

const mapItem = (
  record: SnapshotRecord,
  override: UsesOverride | undefined,
) => {
  const v = record.value as Obj;
  const vague = isVague(v);
  const out: Obj = { ...pick(v, PLAIN_FIELDS) };
  if (vague) {
    delete out.brand;
    delete out.model;
  }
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
        pick(
          p,
          vague ? ["name", "url"] : ["name", "brand", "model", "url"],
        ) as unknown as UsesPart,
    );
  }
  if (v.replaces !== undefined) {
    out.replaces = (v.replaces as Obj[]).map(
      (r) => pick(r, ["name", "url"]) as unknown as UsesReplacement,
    );
  }
  if (override?.traits !== undefined) out.traits = override.traits;
  if (override?.icon !== undefined) out.icon = override.icon;
  // The record's own first image wins; the override is the fallback until
  // the owner's photos are on the records.
  const photo = record.photoFile ?? override?.photo;
  if (photo !== undefined) out.photo = photo;
  // A resolution only counts for the record version it was made for.
  if (!vague && record.thing && record.resolvedCid === record.cid) {
    const { id, name, url, iconFile } = record.thing;
    out.thing = {
      id,
      name,
      ...(url ? { url } : {}),
      ...(iconFile ? { iconFile } : {}),
    };
  }
  if (override?.defaultName !== undefined) {
    out.defaultName = override.defaultName;
  }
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

const norm = (s: string) => s.trim().toLowerCase();

/** A site-only default for an app that is not an item on /uses. */
export interface PlainDefault {
  slot: string;
  name: string;
  /** Where the row goes when the profile has no such role: after this one. */
  after?: string;
}

/**
 * The defaults list from the profile's `defaults`. Roles keep the profile's
 * order. A row is labelled with the role's `label`, else the site's name for a
 * known key (`roleNames`), else the key. Items that are not an item of this
 * snapshot (unresolved, or another repo) or not current (planned, dropped) are
 * skipped; a role left with no items is dropped. A plain default joins the row
 * with the same name, else becomes a row after its `after` row (or last).
 */
export function deriveDefaults(
  snapshot: UsesSnapshot,
  items: UsesItem[],
  plain: PlainDefault[] = [],
  roleNames: Record<string, string> = {},
): UsesDefault[] {
  const byUri = new Map(snapshot.items.map((r, i) => [r.uri, items[i]]));
  const roles = snapshot.profile?.value.defaults;
  const rows: (UsesDefault & { key: string })[] = [];
  for (const role of Array.isArray(roles) ? (roles as Obj[]) : []) {
    const key = norm(String(role.role ?? ""));
    if (!key) continue;
    const slot =
      typeof role.label === "string" && role.label.trim()
        ? role.label
        : (roleNames[key] ?? key);
    const use: UsesDefault["use"] = [];
    for (const uri of Array.isArray(role.items)
      ? (role.items as string[])
      : []) {
      const item = byUri.get(uri);
      if (item?.status !== "using" && item?.status !== "trying") continue;
      use.push({ name: item.defaultName ?? item.name, item });
    }
    if (use.length) rows.push({ key, slot, use });
  }
  for (const p of plain) {
    const want = norm(p.slot);
    const row = rows.find((r) => r.key === want || norm(r.slot) === want);
    if (row) {
      row.use.push({ name: p.name });
      continue;
    }
    const at = p.after ? norm(p.after) : "";
    const index = rows.findIndex((r) => r.key === at || norm(r.slot) === at);
    rows.splice(index < 0 ? rows.length : index + 1, 0, {
      key: want,
      slot: p.slot,
      use: [{ name: p.name }],
    });
  }
  return rows.map(({ slot, use }) => ({ slot, use }));
}
