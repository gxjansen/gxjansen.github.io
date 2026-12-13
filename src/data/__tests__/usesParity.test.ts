/**
 * Parity between the PDS-derived /uses data and the last hand-maintained
 * uses.ts (frozen as a fixture on 2026-12-13, the day of the switch).
 */
import { describe, it, expect } from "vitest";
import fixture from "./fixtures/uses-items-2026-12-13.json";
import snapshot from "../uses.snapshot.json";
import { overrides } from "../uses-overrides";
import { deriveDefaultSlots, deriveFeatured, deriveItems } from "../usesDerive";
import type { UsesSnapshot } from "../usesDerive";

const snap = snapshot as UsesSnapshot;

describe("uses parity with the 2026-12-13 hand-written data", () => {
  const items = deriveItems(snap, overrides);

  it("items deep-equal the fixture", () => {
    expect(items).toEqual(fixture.items);
  });

  it("items strictly equal the fixture (no undefined-valued keys)", () => {
    expect(items).toStrictEqual(fixture.items);
  });

  it("featured equals the fixture", () => {
    expect(deriveFeatured(snap, items)).toStrictEqual(fixture.featured);
  });

  it("defaultSlots equal the fixture", () => {
    expect(deriveDefaultSlots(snap, items)).toStrictEqual(fixture.defaultSlots);
  });
});
