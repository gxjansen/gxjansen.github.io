/**
 * Data for the /uses page.
 *
 * The items come from Guido's `is.using.item` records on his PDS, through the
 * committed snapshot (uses.snapshot.json) plus the site-only overrides
 * (uses-overrides.ts); see usesDerive.ts. `featured` and `defaultSlots` come
 * from his `is.using.profile` record. The hand-written page content is in
 * uses-content.ts. Enum-like fields hold short values; the records hold the
 * full tokens.
 */
import snapshot from "./uses.snapshot.json" with { type: "json" };
import { overrides } from "./uses-overrides.ts";
import { plainDefaults } from "./uses-content.ts";
import type { UsesPrinciple } from "./uses-content.ts";
import {
  deriveDefaultSlots,
  deriveFeatured,
  deriveItems,
  type UsesSnapshot,
} from "./usesDerive.ts";

export {
  principles,
  categoryOrder,
  traitLabels,
  plainDefaults,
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
  /** Slots this part fills, when the default is one part of a bundle. */
  defaultFor?: string[];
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
  /** Display group on the page; one of `categoryOrder`. */
  category?: string;
  contexts?: UsesContext[];
  status: UsesStatus;
  /** Slots on the defaults list this item fills ("Mail client"). */
  defaultFor?: string[];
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
   * Site-only, not a record field: file name in src/assets/images/uses/.
   * Own photos, with metadata stripped and nothing personal in frame. A vendor
   * image only where Guido chose one (interstuhl-twentyfour.jpg).
   */
  photo?: string;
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

/** Items planned but not in use yet, in data order. */
export const plannedItems = items.filter((i) => i.status === "planned");

/**
 * The "app defaults" list (gui.do/defaults, a slashpages.net page). Each slot
 * is filled by the items and bundle parts whose `defaultFor` names it, in
 * data order. `defaultSlots` is the profile's `defaultSlotOrder`;
 * `plainDefaults` (site-only) covers apps that are not items on /uses.
 */
export const defaultSlots: string[] = deriveDefaultSlots(
  snapshot as UsesSnapshot,
  items,
  plainDefaults.map((p) => p.slot),
);

export interface UsesDefault {
  slot: string;
  use: { name: string; item?: UsesItem }[];
}

export const defaults: UsesDefault[] = defaultSlots.map((slot) => {
  const key = norm(slot);
  const use: UsesDefault["use"] = [];
  for (const item of currentItems) {
    if (item.defaultFor?.some((s) => norm(s) === key)) {
      use.push({ name: item.name, item });
    }
    for (const part of item.includes ?? []) {
      if (part.defaultFor?.some((s) => norm(s) === key)) {
        use.push({ name: part.name, item });
      }
    }
  }
  for (const p of plainDefaults) {
    if (norm(p.slot) === key) use.push({ name: p.name });
  }
  return { slot, use };
});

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
