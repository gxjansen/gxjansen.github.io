/**
 * Data for the /uses page.
 *
 * The items come from Guido's `is.using.item` records on his PDS, through the
 * committed snapshot (uses.snapshot.json) plus the site-only overrides
 * (uses-overrides.ts); see usesDerive.ts. `featured` and `defaults` come
 * from his `is.using.profile` record. The hand-written page content is in
 * uses-content.ts. Enum-like fields hold short values; the records hold the
 * full tokens.
 */
import snapshot from "./uses.snapshot.json" with { type: "json" };
import { overrides } from "./uses-overrides.ts";
import { plainDefaults, roleNames } from "./uses-content.ts";
import { categoryOrder as knownCategories } from "./uses-content.ts";
import type { UsesPrinciple } from "./uses-content.ts";
import {
  deriveDefaults,
  deriveFeatured,
  deriveItems,
  type UsesSnapshot,
} from "./usesDerive.ts";

export {
  principles,
  categoryOrder,
  traitLabels,
  plainDefaults,
  roleNames,
  updated,
  lastReviewed,
} from "./uses-content.ts";
export type { UsesPrinciple };

export type UsesKind = "software" | "hardware" | "service";
export type UsesArea = "tech" | "home" | "creative" | "other";
export type UsesStatus = "planned" | "using" | "trying" | "dropped";
export type UsesContext = "professional" | "personal";
/**
 * Site-only filter tags, not a record field. eu: maker or provider based in
 * the EU. openSource: the software is open source. selfHosted: Guido runs it
 * himself.
 */
export type UsesTrait = "eu" | "openSource" | "selfHosted";
export type UsesDroppedReason =
  "replaced" | "wornOut" | "lost" | "sold" | "outgrown";

/** Year ("2026") or year and month ("2026-10"). */
export type PartialDate = `${number}` | `${number}-${number}`;

export interface UsesReplacement {
  name: string;
  url?: string;
}

/** One named thing inside a bundled item (a camera and its lenses). */
export interface UsesPart {
  name: string;
  brand?: string;
  model?: string;
  url?: string;
}

/** The uses.at catalog thing an item resolved to, from the snapshot. */
export interface UsesThing {
  id: string;
  name: string;
  url?: string;
  /** File name in src/assets/images/uses/things/. */
  iconFile?: string;
}

export interface UsesItem {
  /** The thing, or the bundle as a whole. Not the use: that goes in `usedAs`. */
  name: string;
  /** What it is used as, when that differs from what it is ("webcam"). */
  usedAs?: string;
  /** The parts of a bundled item, when `name` covers more than one thing. */
  includes?: UsesPart[];
  url?: string;
  brand?: string;
  model?: string;
  kind?: UsesKind;
  area?: UsesArea;
  /** Display group on the page; `categoryOrder` first, then any other (see `displayCategories`). */
  category?: string;
  contexts?: UsesContext[];
  status: UsesStatus;
  reason?: string;
  downside?: string;
  startedAt?: PartialDate;
  endedAt?: PartialDate;
  droppedReason?: UsesDroppedReason;
  replaces?: UsesReplacement[];
  storyUrl?: string;
  /** Site-only, not a record field: filter tags, see `UsesTrait`. */
  traits?: UsesTrait[];
  /**
   * File name in src/assets/images/uses/: the record's first image
   * (records/<cid>.jpg, downloaded by the snapshot) or else a site-only
   * override. Own photos, with metadata stripped and nothing personal in frame. A vendor
   * image only where Guido chose one (interstuhl-twentyfour.jpg).
   */
  photo?: string;
  /**
   * From uses.at, not a record field: the approved catalog thing this item
   * resolved to. Absent when uses.at has no match or was unreachable.
   */
  thing?: UsesThing;
  /**
   * Site-only: the name shown on the defaults list when it should be one part
   * of a bundle ("Ghostty" for "Ghostty and tmux, with sesh and workmux").
   */
  defaultName?: string;
  /**
   * Site-only: iconify name ("simple-icons:astro", "tabler:rss") shown next to
   * the name when there is no photo. Add new names to the astro-icon include
   * list in astro.config.mjs.
   */
  icon?: string;
}

/**
 * Items in record order, which is the display order within a group. A record
 * added on the PDS shows last in its group.
 */
export const items: UsesItem[] = deriveItems(
  snapshot as UsesSnapshot,
  overrides,
);

/**
 * Site-only: items shown as photo tiles at the top of the page, in the order
 * of the profile's `featured`. The first gets the big tile. Each needs a
 * `photo` (an override).
 */
export const featured: string[] = deriveFeatured(
  snapshot as UsesSnapshot,
  items,
);

const norm = (s: string) => s.trim().toLowerCase();

/** Items in use or being tried, in data order. */
export const currentItems = items.filter(
  (i) => i.status === "using" || i.status === "trying",
);

/** The group for a current item without a category. */
export const otherCategory = "Other";

/**
 * Page groups for the current items: `categoryOrder` first, then every other category the
 * records carry (most items first, then by name), then `otherCategory`. A category added on
 * uses.at shows up here instead of its items silently leaving the page.
 */
export const displayCategories: string[] = (() => {
  const known = new Set<string>(knownCategories);
  const extra = new Map<string, number>();
  let uncategorised = 0;
  for (const item of currentItems) {
    if (!item.category) uncategorised++;
    else if (!known.has(item.category))
      extra.set(item.category, (extra.get(item.category) ?? 0) + 1);
  }
  const rest = [...extra.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
  return [
    ...knownCategories,
    ...rest,
    ...(uncategorised > 0 ? [otherCategory] : []),
  ];
})();

/** Items planned but not in use yet, in data order. */
export const plannedItems = items.filter((i) => i.status === "planned");

/**
 * The "app defaults" list (gui.do/defaults, a slashpages.net page), from the
 * profile's `defaults`: roles in the profile's order, each with its current
 * items in the order the profile lists them. `plainDefaults` (site-only)
 * covers apps that are not items on /uses.
 */
export interface UsesDefault {
  slot: string;
  use: { name: string; item?: UsesItem }[];
}

export const defaults: UsesDefault[] = deriveDefaults(
  snapshot as UsesSnapshot,
  items,
  plainDefaults,
  roleNames,
);

/** Dropped items, in data order. */
export const droppedItems = items.filter((i) => i.status === "dropped");

/** Anchor id of an item on /uses: "use-sony-rx100-v-as-webcam". */
export const usesItemId = (item: UsesItem) =>
  `use-${displayName(item)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/** Current items whose `storyUrl` is the given post (by post id). */
export const itemsForPost = (postId: string) =>
  currentItems.filter((i) =>
    i.storyUrl?.replace(/\/$/, "").endsWith(`/post/${postId}`),
  );

/** Name as shown on the page: "Sony RX100 V as webcam". */
export const displayName = (item: UsesItem) =>
  item.usedAs ? `${item.name} as ${item.usedAs}` : item.name;

/** Current items whose `replaces` names the given dropped item. */
export function replacedBy(dropped: UsesItem): UsesItem[] {
  const key = norm(dropped.name);
  return currentItems.filter((i) =>
    i.replaces?.some((r) => norm(r.name) === key),
  );
}
