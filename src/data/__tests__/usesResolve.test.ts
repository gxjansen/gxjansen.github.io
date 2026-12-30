/**
 * The uses.at resolve step: resolution, the degraded path (uses.at down must
 * never change the items or fail the snapshot), icons and record photos.
 * Offline: the SDK client and fetch are fakes.
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  resolveRecords,
  downloadPhotos,
} from "../../../scripts/uses-resolve-lib.mjs";
import { deriveItems } from "../usesDerive";
import type { SnapshotRecord, UsesSnapshot } from "../usesDerive";

const DID = "did:plc:45uheisi25szrjvjurfpritx";
const uri = (rkey: string) => `at://${DID}/is.using.item/${rkey}`;
const NOW = new Date("2026-12-17T10:00:00.000Z");

const record = (
  rkey: string,
  cid: string,
  extra: object = {},
): SnapshotRecord => ({
  uri: uri(rkey),
  cid,
  value: {
    $type: "is.using.item",
    name: `Item ${rkey}`,
    status: "is.using.defs#statusUsing",
    createdAt: "2026-12-13T00:00:00.000Z",
    ...extra,
  },
});

const thing = (id: string, over: object = {}) => ({
  id,
  name: `Thing ${id}`,
  kind: "software",
  url: `https://${id}.example`,
  icon: { url: `https://img.uses.at/img/icon/${id}.png`, alt: "" },
  discoverable: true,
  status: "approved",
  ...over,
});

const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1,
]);

/**
 * A client whose resolveItems answers like the SDK: `byUri` holds the lookup
 * entry per uri; a thing with status "merged" is replaced by `things[mergedInto]`.
 */
function client(
  byUri: Record<string, { cid?: string; thing?: any; pending?: boolean }>,
  things: Record<string, any> = {},
) {
  const calls = { resolveItems: 0 };
  return {
    calls,
    client: {
      resolveItems: async (uris: string[]) => {
        calls.resolveItems++;
        return {
          items: uris.map((u) => {
            const e = byUri[u] ?? {};
            if (e.pending) return { uri: u, status: "pending", cid: e.cid };
            let t = e.thing;
            if (t?.status === "merged") t = things[t.mergedInto];
            else if (t && things[t.id]) t = things[t.id];
            return t
              ? { uri: u, status: "resolved", cid: e.cid, thing: t }
              : { uri: u, status: "unmatched", cid: e.cid };
          }),
        };
      },
    } as never,
  };
}

const down = (stopped = "unavailable") =>
  ({
    resolveItems: async (uris: string[]) => ({
      items: uris.map((uri) => ({ uri, status: "unavailable" })),
      stopped,
    }),
  }) as never;

const iconFetch = (async () =>
  new Response(PNG, { status: 200 })) as unknown as typeof fetch;

const dir = () => mkdtempSync(join(tmpdir(), "uses-resolve-"));

describe("resolveRecords", () => {
  it("resolves approved things and downloads the icon once", async () => {
    const iconDir = dir();
    const recs = [record("3a", "cidA"), record("3b", "cidB")];
    const { client: c } = client(
      { [uri("3a")]: { cid: "cidA", thing: thing("t1") } },
      { t1: thing("t1") },
    );
    const out = await resolveRecords(recs, {
      client: c,
      fetch: iconFetch,
      iconDir,
      now: () => NOW,
    });
    expect(out[0]).toMatchObject({
      resolvedCid: "cidA",
      resolvedAt: NOW.toISOString(),
      thing: {
        id: "t1",
        name: "Thing t1",
        url: "https://t1.example",
        iconFile: "t1.png",
      },
    });
    expect(out[1].thing).toBeUndefined();
    expect(readdirSync(iconDir)).toEqual(["t1.png"]);
  });

  it("never looks up or resolves a record with detail set", async () => {
    const iconDir = dir();
    const vague = record("3a", "cidA", { detail: "is.using.defs#detailLine" });
    const asked: string[] = [];
    const c = {
      resolveItems: async (uris: string[]) => {
        asked.push(...uris);
        return {
          items: uris.map((u) => ({
            uri: u,
            status: "resolved",
            cid: "cidA",
            thing: thing("t1"),
          })),
        };
      },
    } as never;
    const out = await resolveRecords([vague, record("3b", "cidA")], {
      client: c,
      fetch: iconFetch,
      iconDir,
      now: () => NOW,
    });
    expect(asked).toEqual([uri("3b")]);
    expect(out[0].thing).toBeUndefined();
    expect(out[0].resolvedCid).toBeUndefined();
    expect(out[1].thing?.id).toBe("t1");
  });

  it("drops a carried resolution once the record has detail", async () => {
    const prev = {
      ...record("3a", "cidA"),
      thing: { id: "t1", name: "T" },
      resolvedAt: NOW.toISOString(),
      resolvedCid: "cidA",
    };
    const out = await resolveRecords(
      [record("3a", "cidA", { detail: "is.using.defs#detailType" })],
      { previous: [prev], client: down(), fetch: iconFetch, iconDir: dir() },
    );
    expect(out[0].thing).toBeUndefined();
  });

  it("skips unapproved things and non-PNG or foreign-host icons", async () => {
    const iconDir = dir();
    const recs = [record("3a", "a"), record("3b", "b"), record("3c", "c")];
    const { client: c } = client(
      {
        [uri("3a")]: { thing: thing("t1", { discoverable: false }) },
        [uri("3b")]: { thing: thing("t2") },
        [uri("3c")]: {
          thing: thing("t3", {
            icon: { url: "https://evil.example/x.png", alt: "" },
          }),
        },
      },
      {
        t2: thing("t2"),
        t3: thing("t3", {
          icon: { url: "https://evil.example/x.png", alt: "" },
        }),
      },
    );
    const html = (async () =>
      new Response("<html>", { status: 200 })) as unknown as typeof fetch;
    const out = await resolveRecords(recs, {
      client: c,
      fetch: html,
      iconDir,
    });
    expect(out[0].thing).toBeUndefined();
    expect(out[1].thing).toEqual({
      id: "t2",
      name: "Thing t2",
      url: "https://t2.example",
    });
    expect(out[2].thing?.iconFile).toBeUndefined();
    expect(existsSync(join(iconDir, "t2.png"))).toBe(false);
  });

  it("follows a merged thing to its target", async () => {
    const recs = [record("3a", "a")];
    const { client: c } = client(
      {
        [uri("3a")]: {
          thing: thing("old", { status: "merged", mergedInto: "new" }),
        },
      },
      { new: thing("new") },
    );
    const [out] = await resolveRecords(recs, {
      client: c,
      fetch: iconFetch,
      iconDir: dir(),
    });
    expect(out.thing?.id).toBe("new");
  });

  it("keeps resolvedAt while the resolution is unchanged", async () => {
    const recs = [record("3a", "a")];
    const iconDir = dir();
    const { client: c } = client(
      { [uri("3a")]: { thing: thing("t1") } },
      { t1: thing("t1") },
    );
    const first = await resolveRecords(recs, {
      client: c,
      fetch: iconFetch,
      iconDir,
      now: () => NOW,
    });
    const second = await resolveRecords(recs, {
      previous: first,
      client: c,
      fetch: (async () => {
        throw new Error("icon must not download again");
      }) as unknown as typeof fetch,
      iconDir,
      now: () => new Date("2027-01-01T00:00:00Z"),
    });
    expect(second).toEqual(first);
  });

  describe("uses.at down", () => {
    const iconDir = dir();
    const items = [record("3a", "a"), record("3b", "b"), record("3c", "c")];
    const previous = items.slice(0, 2).map((r) => ({
      ...r,
      thing: { id: "t1", name: "Thing t1" },
      resolvedAt: NOW.toISOString(),
      resolvedCid: r.cid,
    }));
    // 3b was edited after it was resolved; 3c was never resolved.
    const edited = [items[0], { ...items[1], cid: "b2" }, items[2]];

    for (const error of ["unavailable", "rate_limited"]) {
      it(`${error}: keeps unchanged items, drops the edited one, same items`, async () => {
        const out = await resolveRecords(edited, {
          previous,
          client: down(error),
          fetch: iconFetch,
          iconDir,
        });
        expect(out.map((r) => r.uri)).toEqual(edited.map((r) => r.uri));
        expect(out.map((r) => r.value)).toEqual(edited.map((r) => r.value));
        expect(out[0].thing?.id).toBe("t1");
        expect(out[1].thing).toBeUndefined();
        expect(out[1].resolvedCid).toBeUndefined();
        expect(out[2].thing).toBeUndefined();
      });
    }

    it("a client that throws is also survivable", async () => {
      const out = await resolveRecords(edited, {
        previous,
        client: {
          resolveItems: async () => {
            throw new Error("boom");
          },
        } as never,
        fetch: iconFetch,
        iconDir,
      });
      expect(out).toHaveLength(3);
      expect(out[0].thing?.id).toBe("t1");
    });

    it("an index that lags the PDS (cid mismatch) counts as unknown", async () => {
      const { client: c } = client({
        [uri("3a")]: { cid: "older", thing: thing("t9") },
      });
      const [out] = await resolveRecords([items[0]], {
        previous,
        client: c,
        fetch: iconFetch,
        iconDir,
      });
      expect(out.thing?.id).toBe("t1");
    });
  });
});

describe("deriveItems with resolved data", () => {
  const snap = (r: object): UsesSnapshot =>
    ({ did: DID, items: [r], profile: null }) as unknown as UsesSnapshot;

  it("exposes the thing only for the cid it was resolved for", () => {
    const r = {
      ...record("3a", "a"),
      thing: { id: "t1", name: "T", iconFile: "t1.png", iconUrl: "https://x" },
      resolvedAt: NOW.toISOString(),
      resolvedCid: "a",
    };
    expect(deriveItems(snap(r), {})[0].thing).toEqual({
      id: "t1",
      name: "T",
      iconFile: "t1.png",
    });
    expect(deriveItems(snap({ ...r, cid: "a2" }), {})[0].thing).toBeUndefined();
  });

  it("the record photo wins, the override is the fallback", () => {
    const withPhoto = { ...record("3a", "a"), photoFile: "records/x.jpg" };
    expect(
      deriveItems(snap(withPhoto), { [uri("3a")]: { photo: "o.jpg" } })[0]
        .photo,
    ).toBe("records/x.jpg");
    expect(
      deriveItems(snap(record("3a", "a")), {
        [uri("3a")]: { photo: "o.jpg" },
      })[0].photo,
    ).toBe("o.jpg");
  });
});

describe("downloadPhotos", () => {
  const img = (cid: string, mimeType = "image/jpeg") => ({
    images: [{ image: { ref: { $link: cid }, mimeType }, alt: "a" }],
  });

  it("downloads the first image once through getBlob", async () => {
    const d = dir();
    let calls = 0;
    const f = (async (u: URL) => {
      calls++;
      expect(u.pathname).toBe("/xrpc/com.atproto.sync.getBlob");
      expect(u.searchParams.get("cid")).toBe("bafyx");
      return new Response(Uint8Array.from([1, 2, 3]));
    }) as unknown as typeof fetch;
    const recs = [record("3a", "a", img("bafyx")), record("3b", "b")];
    const ctx = { did: DID, pds: "https://pds.example", dir: d, fetch: f };
    const out = await downloadPhotos(recs, ctx);
    expect(out[0].photoFile).toBe("records/bafyx.jpg");
    expect(out[1].photoFile).toBeUndefined();
    await downloadPhotos(recs, ctx);
    expect(calls).toBe(1);
  });

  it("a failed download leaves the record without a photo, not failing", async () => {
    const f = (async () =>
      new Response("no", { status: 500 })) as unknown as typeof fetch;
    const out = await downloadPhotos([record("3a", "a", img("bafyy"))], {
      did: DID,
      pds: "https://pds.example",
      dir: dir(),
      fetch: f,
    });
    expect(out[0].photoFile).toBeUndefined();
  });
});

describe("committed snapshot without uses.at", () => {
  it("shows the same items whether or not anything is resolved", async () => {
    const { default: committed } = await import("../uses.snapshot.json");
    const full = committed as unknown as UsesSnapshot;
    const bare = {
      ...full,
      items: full.items.map(
        ({ thing: _t, resolvedAt: _a, resolvedCid: _c, ...rest }) => rest,
      ),
    } as UsesSnapshot;
    const strip = (items: ReturnType<typeof deriveItems>) =>
      items.map(({ thing: _t, ...rest }) => rest);
    expect(strip(deriveItems(bare, {}))).toEqual(strip(deriveItems(full, {})));
    expect(deriveItems(bare, {}).every((i) => !i.thing)).toBe(true);
  });
});
