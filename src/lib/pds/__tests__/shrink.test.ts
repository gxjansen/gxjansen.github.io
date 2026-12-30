import { describe, it, expect } from "vitest";
import {
  allowShrinkFromEnv,
  guardFingerprints,
  isSuspiciousShrink,
} from "../../../../scripts/pds-shrink.mjs";

describe("isSuspiciousShrink", () => {
  it("flags any drop to zero", () => {
    expect(isSuspiciousShrink(1, 0)).toBe(true);
    expect(isSuspiciousShrink(21, 0)).toBe(true);
  });

  it("flags losing more than half of 10 or more records", () => {
    expect(isSuspiciousShrink(20, 9)).toBe(true);
    expect(isSuspiciousShrink(20, 10)).toBe(false);
    expect(isSuspiciousShrink(10, 4)).toBe(true);
  });

  it("lets small collections shrink as long as something is left", () => {
    expect(isSuspiciousShrink(5, 1)).toBe(false);
    expect(isSuspiciousShrink(9, 2)).toBe(false);
  });

  it("never flags growth or an already empty collection", () => {
    expect(isSuspiciousShrink(0, 0)).toBe(false);
    expect(isSuspiciousShrink(3, 4)).toBe(false);
  });
});

describe("allowShrinkFromEnv", () => {
  it("only accepts ALLOW_SHRINK=1", () => {
    expect(allowShrinkFromEnv({ ALLOW_SHRINK: "1" })).toBe(true);
    expect(allowShrinkFromEnv({ ALLOW_SHRINK: "true" })).toBe(false);
    expect(allowShrinkFromEnv({})).toBe(false);
  });
});

describe("guardFingerprints", () => {
  const fp = (records: number, sha256: string) => ({ records, sha256 });

  it("keeps the old entry and warns when a collection reads as empty", () => {
    const current = { "at.marque.domain": fp(21, "old"), x: fp(5, "x1") };
    const next = { "at.marque.domain": fp(0, "empty"), x: fp(6, "x2") };
    const { fingerprints, warnings } = guardFingerprints(current, next);
    expect(fingerprints["at.marque.domain"]).toEqual(fp(21, "old"));
    expect(fingerprints.x).toEqual(fp(6, "x2"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/at\.marque\.domain: 21 -> 0 records/);
    expect(warnings[0]).toContain("ALLOW_SHRINK=1");
  });

  it("keeps the old entry on a big proportional drop", () => {
    const { fingerprints, warnings } = guardFingerprints(
      { c: fp(40, "old") },
      { c: fp(3, "new") },
    );
    expect(fingerprints.c.sha256).toBe("old");
    expect(warnings).toHaveLength(1);
  });

  it("passes small drops and edits through", () => {
    const { fingerprints, warnings } = guardFingerprints(
      { c: fp(5, "old") },
      { c: fp(4, "new") },
    );
    expect(fingerprints.c.sha256).toBe("new");
    expect(warnings).toEqual([]);
  });

  it("accepts the drop with allowShrink", () => {
    const { fingerprints, warnings } = guardFingerprints(
      { c: fp(21, "old") },
      { c: fp(0, "empty") },
      { allowShrink: true },
    );
    expect(fingerprints.c.sha256).toBe("empty");
    expect(warnings).toEqual([]);
  });

  it("takes new collections as they are", () => {
    const { fingerprints, warnings } = guardFingerprints(
      {},
      { c: fp(0, "empty") },
    );
    expect(fingerprints.c.records).toBe(0);
    expect(warnings).toEqual([]);
  });
});
