/**
 * Every collection a page loads at build time must be fingerprinted, or the
 * daily snapshot run won't notice its changes and the page goes stale until
 * the next unrelated deploy (scripts/pds-fingerprints.mjs).
 */
import { describe, it, expect } from "vitest";
import fingerprints from "../pds-fingerprints.json";
import { KEYTRACE_COLLECTION } from "../../lib/keytrace";
import { MARQUE_COLLECTION } from "../../lib/marque";
import { HONOR_COLLECTION } from "../../lib/honors";
import {
  GRAIN_GALLERY_COLLECTION,
  GRAIN_ITEM_COLLECTION,
  GRAIN_PHOTO_COLLECTION,
  PFP_SINCE,
} from "../../lib/pfp";

const GRAIN_COLLECTIONS = [
  GRAIN_GALLERY_COLLECTION,
  GRAIN_ITEM_COLLECTION,
  GRAIN_PHOTO_COLLECTION,
];

describe("pds fingerprints", () => {
  it("covers every collection loaded at build time", () => {
    for (const c of [
      KEYTRACE_COLLECTION,
      MARQUE_COLLECTION,
      HONOR_COLLECTION,
      ...GRAIN_COLLECTIONS,
    ]) {
      expect(Object.keys(fingerprints), c).toContain(c);
    }
  });

  it("reads Grain from the /pfp cutoff on, not the whole collection", () => {
    const f = fingerprints as Record<string, { since?: string }>;
    for (const c of GRAIN_COLLECTIONS) {
      expect(f[c].since, c).toBe(PFP_SINCE);
    }
  });
});
