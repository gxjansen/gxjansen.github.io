/**
 * The /uses "Defaults" list is built from the profile's `defaults`. These
 * tests gate PDS edits: every role the profile lists keeps at least one
 * current item, and every row on the page has an app.
 */
import { describe, it, expect } from "vitest";
import snapshot from "../uses.snapshot.json";
import { defaults, items, plainDefaults } from "../uses";
import type { UsesSnapshot } from "../usesDerive";

const norm = (s: string) => s.trim().toLowerCase();
const roles = ((snapshot as UsesSnapshot).profile?.value.defaults ?? []) as {
  role: string;
  items: string[];
}[];
const byUri = new Map(
  (snapshot as UsesSnapshot).items.map((r) => [
    r.uri,
    String(r.value.status).replace("is.using.defs#status", "").toLowerCase(),
  ]),
);

describe("uses defaults", () => {
  it("the profile lists roles", () => {
    expect(roles.length).toBeGreaterThan(0);
  });

  it("every role keeps at least one current item", () => {
    for (const r of roles) {
      const current = r.items.filter((u) =>
        ["using", "trying"].includes(byUri.get(u) ?? ""),
      );
      expect(current.length, r.role).toBeGreaterThan(0);
    }
  });

  it("every row has at least one app", () => {
    for (const d of defaults) {
      expect(d.use.length, d.slot).toBeGreaterThan(0);
    }
  });

  it("plain defaults are not items on /uses", () => {
    for (const p of plainDefaults) {
      const asItem = items.some((i) => norm(i.name) === norm(p.name));
      expect(asItem, p.name).toBe(false);
    }
  });

  it("has no duplicate roles or rows", () => {
    const keys = roles.map((r) => norm(r.role));
    expect(new Set(keys).size).toBe(keys.length);
    const slots = defaults.map((d) => norm(d.slot));
    expect(new Set(slots).size).toBe(slots.length);
  });
});
