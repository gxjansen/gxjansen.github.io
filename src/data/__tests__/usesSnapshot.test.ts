/**
 * Fail-closed checks for the is.using snapshot: lexicon validity, the known
 * token check for the open sets, rkey ordering and the shrink guard.
 */
import { describe, it, expect } from "vitest";
import committed from "../uses.snapshot.json";
import type { UsesSnapshot } from "../../../scripts/uses-snapshot-lib.mjs";
import {
  sortByRkey,
  validateSnapshot,
  shrinkError,
  redactVague,
} from "../../../scripts/uses-snapshot-lib.mjs";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const uri = (rkey: string) => `at://${DID}/is.using.item/${rkey}`;

const item = (rkey: string, over: Record<string, unknown> = {}) => ({
  uri: uri(rkey),
  value: {
    $type: "is.using.item",
    name: "Example",
    status: "is.using.defs#statusUsing",
    createdAt: "2026-12-13T00:00:00.000Z",
    ...over,
  },
});

const snap = (items: ReturnType<typeof item>[]) => ({
  did: DID,
  items,
  profile: null,
});

describe("uses snapshot", () => {
  it("committed snapshot validates against the lexicon", () => {
    expect(validateSnapshot(committed as UsesSnapshot)).toEqual([]);
  });

  it("an unknown required token is reported", () => {
    const bad = item("3bad", { status: "is.using.defs#statusUsng" });
    const messages = validateSnapshot(snap([item("3good"), bad]));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(bad.uri);
    expect(messages[0]).toContain("status");
  });

  it("a missing required field is reported", () => {
    const bad = item("3bad");
    delete (bad.value as Record<string, unknown>).createdAt;
    const messages = validateSnapshot(snap([bad]));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(bad.uri);
    expect(messages[0]).toContain("createdAt");
  });

  it("items sort by rkey", () => {
    const sorted = sortByRkey([item("3c"), item("3a"), item("3b")]);
    expect(sorted.map((r) => r.uri.split("/").pop())).toEqual([
      "3a",
      "3b",
      "3c",
    ]);
  });

  it("shrinking is an error, growing and equal are not", () => {
    const two = snap([item("3a"), item("3b")]);
    const one = snap([item("3a")]);
    expect(shrinkError(two, one)).toEqual(expect.any(String));
    expect(shrinkError(one, two)).toBeNull();
    expect(shrinkError(two, two)).toBeNull();
  });

  it("losing the profile is an error, gaining or keeping it is not", () => {
    const profile = {
      uri: `at://${DID}/is.using.profile/self`,
      value: {
        $type: "is.using.profile",
        createdAt: "2026-12-13T00:00:00.000Z",
      },
    };
    const withP = { ...snap([item("3a")]), profile };
    const without = snap([item("3a")]);
    expect(shrinkError(withP, without)).toEqual(expect.any(String));
    expect(shrinkError(without, withP)).toBeNull();
    expect(shrinkError(withP, withP)).toBeNull();
  });

  it("unknown top-level and nested fields pass validation", () => {
    const rec = item("3a", {
      futureField: "x",
      includes: [{ name: "Part", futurePartField: 1 }],
    });
    expect(validateSnapshot(snap([rec]))).toEqual([]);
  });

  it("accepts images in the JSON blob form the PDS returns", () => {
    const rec = item("3a", {
      images: [
        {
          image: {
            $type: "blob",
            ref: {
              $link:
                "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku",
            },
            mimeType: "image/jpeg",
            size: 12345,
          },
          alt: "A desk",
        },
      ],
    });
    expect(validateSnapshot(snap([rec]))).toEqual([]);
    expect((rec.value as Record<string, unknown>).images).toEqual([
      expect.objectContaining({
        image: expect.objectContaining({ $type: "blob" }),
      }),
    ]);
  });

  it("contexts reports only the one bad element in a mixed array", () => {
    const rec = item("3a", {
      contexts: [
        "is.using.defs#contextPersonal",
        "is.using.defs#contextBogus",
        "is.using.defs#contextProfessional",
      ],
    });
    const messages = validateSnapshot(snap([rec]));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("contextBogus");
  });

  describe("detail", () => {
    const full = {
      brand: "Canon",
      model: "EOS R6 Mark II",
      identifiers: [{ scheme: "gtin", value: "4549292200000" }],
      includes: [
        {
          name: "Lens",
          brand: "Canon",
          model: "RF 50",
          url: "https://x.example",
        },
      ],
    };

    it("validates against the vendored lexicon", () => {
      for (const detail of [
        "is.using.defs#detailLine",
        "is.using.defs#detailType",
      ]) {
        expect(validateSnapshot(snap([item("3a", { detail })]))).toEqual([]);
      }
    });

    it("redactVague drops model and identifiers, item and parts, keeps detail", () => {
      const out = redactVague({
        ...item("3a").value,
        ...full,
        detail: "is.using.defs#detailLine",
      });
      expect(out).not.toHaveProperty("model");
      expect(out).not.toHaveProperty("identifiers");
      expect(out.brand).toBe("Canon");
      expect(out.detail).toBe("is.using.defs#detailLine");
      expect(out.includes).toStrictEqual([
        { name: "Lens", brand: "Canon", url: "https://x.example" },
      ]);
      expect(validateSnapshot(snap([{ uri: uri("3a"), value: out }]))).toEqual(
        [],
      );
    });

    it("redactVague returns a record without detail unchanged", () => {
      const value = { ...item("3a").value, ...full };
      expect(redactVague(value)).toBe(value);
    });
  });
});
