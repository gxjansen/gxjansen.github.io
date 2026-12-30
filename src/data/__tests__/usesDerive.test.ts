import { describe, it, expect } from "vitest";
import snapshot from "../uses.snapshot.json";
import { overrides } from "../uses-overrides";
import { deriveDefaults, deriveFeatured, deriveItems } from "../usesDerive";
import type { UsesSnapshot } from "../usesDerive";

const snap = snapshot as UsesSnapshot;
const DID = snap.did;
const uri = (rkey: string, did = DID) => `at://${did}/is.using.item/${rkey}`;

const rec = (rkey: string, value: Record<string, unknown>, did = DID) => ({
  uri: uri(rkey, did),
  value: {
    $type: "is.using.item",
    status: "is.using.defs#statusUsing",
    createdAt: "2026-12-13T00:00:00.000Z",
    ...value,
  },
});

const synth = (
  items: ReturnType<typeof rec>[],
  profile: UsesSnapshot["profile"] = null,
): UsesSnapshot => ({ did: DID, items, profile });

const profile = (value: Record<string, unknown>) => ({
  uri: `at://${DID}/is.using.profile/self`,
  value: {
    $type: "is.using.profile",
    createdAt: "2026-12-13T00:00:00.000Z",
    ...value,
  },
});

describe("uses derivation", () => {
  it("every override uri exists in the snapshot", () => {
    const uris = new Set(snap.items.map((i) => i.uri));
    const missing = Object.keys(overrides).filter((u) => !uris.has(u));
    expect(missing, "remove these overrides").toEqual([]);
  });

  it("an item without overrides has no traits, icon or photo", () => {
    const s = synth([rec("3a", { name: "Plain thing", category: "Home" })]);
    const [item] = deriveItems(s, {});
    expect(item).not.toHaveProperty("traits");
    expect(item).not.toHaveProperty("icon");
    expect(item).not.toHaveProperty("photo");
  });

  it("applies overrides by uri", () => {
    const s = synth([rec("3a", { name: "Thing" })]);
    const [item] = deriveItems(s, {
      [uri("3a")]: { traits: ["eu"], icon: "tabler:rss", photo: "x.jpg" },
    });
    expect(item.traits).toEqual(["eu"]);
    expect(item.icon).toBe("tabler:rss");
    expect(item.photo).toBe("x.jpg");
  });

  it("a new item sorts last in its category", () => {
    const items = deriveItems(
      synth([
        rec("3a", { name: "Old", category: "Home" }),
        rec("3b", { name: "Other", category: "Gaming" }),
        rec("3z", { name: "New", category: "Home" }),
      ]),
      {},
    );
    const home = items.filter((i) => i.category === "Home").map((i) => i.name);
    expect(home).toEqual(["Old", "New"]);
  });

  it("maps tokens to short values", () => {
    const [item] = deriveItems(
      synth([
        rec("3a", {
          name: "Gone",
          status: "is.using.defs#statusDropped",
          droppedReason: "is.using.defs#droppedWornOut",
          kind: "is.using.defs#kindHardware",
          area: "is.using.defs#areaTech",
          contexts: ["is.using.defs#contextProfessional"],
        }),
      ]),
      {},
    );
    expect(item).toMatchObject({
      status: "dropped",
      droppedReason: "wornOut",
      kind: "hardware",
      area: "tech",
      contexts: ["professional"],
    });
  });

  it("record-only fields never reach UsesItem", () => {
    const [item] = deriveItems(
      synth([
        rec("3a", {
          name: "Thing",
          includes: [{ name: "P", futureKey: 1 }],
          replaces: [{ name: "R", futureKey: 2 }],
          importSource: "is.using.defs#importUsesPage",
          updatedAt: "2026-12-14T00:00:00.000Z",
          images: [],
          details: "x",
          identifiers: [],
          excludeFromCounts: true,
          announcedStatus: "is.using.defs#statusUsing",
        }),
      ]),
      {},
    );
    expect(item.includes).toStrictEqual([{ name: "P" }]);
    expect(item.replaces).toStrictEqual([{ name: "R" }]);
    for (const k of [
      "$type",
      "importSource",
      "createdAt",
      "updatedAt",
      "images",
      "details",
      "identifiers",
      "excludeFromCounts",
      "announcedStatus",
    ]) {
      expect(item, k).not.toHaveProperty(k);
    }
  });

  describe("detail", () => {
    const full = {
      name: "Canon EOS R6",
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
    const resolved = {
      cid: "a",
      resolvedCid: "a",
      thing: {
        id: "t1",
        name: "Canon EOS R6 Mark II",
        url: "https://t1.example",
      },
    };

    for (const detail of [
      "is.using.defs#detailLine",
      "is.using.defs#detailType",
      "is.using.defs#detailFuture",
    ]) {
      it(`${detail} yields no brand, model, part models or thing`, () => {
        const s = synth([{ ...rec("3a", { ...full, detail }), ...resolved }]);
        const [item] = deriveItems(s, {});
        expect(item.name).toBe("Canon EOS R6");
        for (const k of ["brand", "model", "identifiers", "thing", "detail"]) {
          expect(item, k).not.toHaveProperty(k);
        }
        expect(item.includes).toStrictEqual([
          { name: "Lens", url: "https://x.example" },
        ]);
      });
    }

    it("a record without detail is unchanged", () => {
      const s = synth([{ ...rec("3a", full), ...resolved }]);
      const [item] = deriveItems(s, {});
      expect(item).toMatchObject({ brand: "Canon", model: "EOS R6 Mark II" });
      expect(item.includes).toStrictEqual([
        {
          name: "Lens",
          brand: "Canon",
          model: "RF 50",
          url: "https://x.example",
        },
      ]);
      expect(item.thing).toEqual({
        id: "t1",
        name: "Canon EOS R6 Mark II",
        url: "https://t1.example",
      });
    });

    it("still applies AT-URI-keyed overrides", () => {
      const s = synth([
        rec("3a", { ...full, detail: "is.using.defs#detailLine" }),
      ]);
      const [item] = deriveItems(s, {
        [uri("3a")]: { traits: ["eu"], icon: "tabler:rss", defaultName: "Cam" },
      });
      expect(item).toMatchObject({
        traits: ["eu"],
        icon: "tabler:rss",
        defaultName: "Cam",
      });
    });
  });

  it("an unknown token does not crash", () => {
    const [item] = deriveItems(
      synth([rec("3a", { name: "T", kind: "is.using.defs#kindWeird" })]),
      {},
    );
    expect(item.kind).toBe("weird");
  });

  describe("featured", () => {
    const items = synth([
      rec("3a", { name: "A" }),
      rec("3b", { name: "B" }),
      rec("3c", { name: "C" }),
    ]);
    const ov = {
      [uri("3a")]: { photo: "a.jpg" },
      [uri("3b")]: { photo: "b.jpg" },
    };

    it("follows the profile order", () => {
      const s = {
        ...items,
        profile: profile({ featured: [uri("3b"), uri("3a")] }),
      };
      expect(deriveFeatured(s, deriveItems(s, ov))).toEqual(["B", "A"]);
    });

    it("skips a deleted uri, another repo's uri and an item without photo", () => {
      const s = {
        ...items,
        profile: profile({
          featured: [
            uri("3gone"),
            uri("3a", "did:plc:other"),
            uri("3c"),
            uri("3b"),
            uri("3a"),
          ],
        }),
      };
      expect(deriveFeatured(s, deriveItems(s, ov))).toEqual(["B", "A"]);
    });

    it("skips an item that is not current", () => {
      const s = synth(
        [
          rec("3a", { name: "A" }),
          rec("3d", { name: "D", status: "is.using.defs#statusDropped" }),
          rec("3b", { name: "B" }),
        ],
        profile({ featured: [uri("3d"), uri("3b"), uri("3a")] }),
      );
      const o = {
        [uri("3a")]: { photo: "a.jpg" },
        [uri("3b")]: { photo: "b.jpg" },
        [uri("3d")]: { photo: "d.jpg" },
      };
      expect(deriveFeatured(s, deriveItems(s, o))).toEqual(["B", "A"]);
    });

    it("is empty without a profile", () => {
      expect(deriveFeatured(items, deriveItems(items, ov))).toEqual([]);
    });
  });

  describe("defaults", () => {
    const names = { mail: "Mail client", notes: "Notes" };
    const s = synth(
      [
        rec("3a", { name: "A" }),
        rec("3b", { name: "B" }),
        rec("3c", { name: "C", status: "is.using.defs#statusPlanned" }),
        rec("3d", { name: "D", status: "is.using.defs#statusDropped" }),
        rec("3e", { name: "E", status: "is.using.defs#statusTrying" }),
      ],
      profile({
        defaults: [
          { role: "Notes ", items: [uri("3b"), uri("3a")] },
          { role: "mail", label: "Mail!", items: [uri("3e")] },
          { role: "mystery-tool", items: [uri("3a")] },
          { role: "gone", items: [uri("3c"), uri("3d"), uri("3z")] },
          { role: "other", items: [uri("3a", "did:plc:other")] },
        ],
      }),
    );
    const run = (plain: Parameters<typeof deriveDefaults>[2] = []) =>
      deriveDefaults(s, deriveItems(s, {}), plain, names).map((d) => [
        d.slot,
        d.use.map((u) => u.name),
      ]);

    it("keeps the profile order, items in listed order", () => {
      expect(run()[0]).toEqual(["Notes", ["B", "A"]]);
    });

    it("labels with the label, else the known name, else the key", () => {
      expect(run().map(([slot]) => slot)).toEqual([
        "Notes",
        "Mail!",
        "mystery-tool",
      ]);
    });

    it("skips planned, dropped, missing and other-repo items and empty roles", () => {
      expect(run().map(([slot]) => slot)).not.toContain("gone");
      expect(run().map(([slot]) => slot)).not.toContain("other");
    });

    it("is empty without a profile or defaults", () => {
      const none = synth([rec("3a", { name: "A" })]);
      expect(deriveDefaults(none, deriveItems(none, {}))).toEqual([]);
    });

    it("joins a plain default to its role, else places it after `after`", () => {
      expect(run([{ slot: "notes", name: "Paper" }])[0]).toEqual([
        "Notes",
        ["B", "A", "Paper"],
      ]);
      expect(run([{ slot: "Search", name: "DDG", after: "Notes" }])[1]).toEqual(
        ["Search", ["DDG"]],
      );
      expect(run([{ slot: "Search", name: "DDG" }]).at(-1)).toEqual([
        "Search",
        ["DDG"],
      ]);
    });

    it("uses an item's defaultName", () => {
      const named = deriveItems(s, { [uri("3b")]: { defaultName: "Bee" } });
      expect(deriveDefaults(s, named)[0].use[0].name).toBe("Bee");
    });
  });
});
