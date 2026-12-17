/**
 * Parity between the PDS-derived /uses data and the last hand-maintained
 * uses.ts (frozen as a fixture on 2026-12-13, the day of the switch).
 */
import { describe, it, expect } from "vitest";
import fixture from "./fixtures/uses-items-2026-12-13.json";
import snapshot from "../uses.snapshot.json";
import { overrides } from "../uses-overrides";
import { plainDefaults, roleNames } from "../uses-content";
import { deriveDefaults, deriveFeatured, deriveItems } from "../usesDerive";
import type { UsesSnapshot } from "../usesDerive";

const snap = snapshot as UsesSnapshot;

describe("uses parity with the 2026-12-13 hand-written data", () => {
  const derived = deriveItems(snap, overrides);
  // `thing` comes from uses.at, after the fixture was frozen.
  const items = derived.map(
    ({ defaultName: _defaultName, thing: _thing, ...rest }) => rest,
  );
  // The fixture predates the profile's `defaults`: defaultFor moved there.
  const expected = fixture.items.map((item) => {
    const { defaultFor: _defaultFor, ...rest } = item as Record<
      string,
      unknown
    >;
    if (Array.isArray(rest.includes)) {
      rest.includes = rest.includes.map(
        ({ defaultFor: _p, ...part }: Record<string, unknown>) => part,
      );
    }
    return rest;
  });

  it("items deep-equal the fixture", () => {
    expect(items).toEqual(expected);
  });

  it("items strictly equal the fixture (no undefined-valued keys)", () => {
    expect(items).toStrictEqual(expected);
  });

  it("featured equals the fixture", () => {
    expect(deriveFeatured(snap, derived)).toStrictEqual(fixture.featured);
  });

  it("default rows equal the fixture's slots, in order", () => {
    const rows = deriveDefaults(snap, derived, plainDefaults, roleNames);
    expect(rows.map((r) => r.slot)).toStrictEqual(fixture.defaultSlots);
  });
});
