/**
 * scripts/lib/atproto.mjs: the shared PDS read client of the snapshot
 * scripts. fetch is mocked; no test touches the network.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GUIDO_DID,
  HttpError,
  didDocumentUrl,
  getJson,
  getRecord,
  isRecordNotFound,
  isTransient,
  listRecords,
  parseJson,
  resolvePds,
  tidMs,
} from "../../scripts/lib/atproto.mjs";

const fast = { backoffMs: 0 };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(...responses: Array<Response | Error>) {
  const fn = vi.fn(async (_url: string | URL, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error("no more stubbed responses");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isTransient", () => {
  it.each([
    [500, true],
    [502, true],
    [503, true],
    [429, true],
    [408, true],
    [1, true], // XRPC Unknown: no HTTP response
    [2, true], // XRPC InvalidResponse
    [400, false],
    [401, false],
    [403, false],
    [404, false],
  ])("status %i -> %s", (status, expected) => {
    expect(isTransient({ status })).toBe(expected);
  });

  it("treats network errors and timeouts as transient", () => {
    const fetchFailed = new TypeError("fetch failed", {
      cause: Object.assign(new Error("getaddrinfo"), { code: "ENOTFOUND" }),
    });
    expect(isTransient(fetchFailed)).toBe(true);
    expect(
      isTransient(new DOMException("The operation timed out", "TimeoutError")),
    ).toBe(true);
    expect(
      isTransient(Object.assign(new Error("x"), { code: "ECONNRESET" })),
    ).toBe(true);
  });

  it("does not treat a plain error (a bug) as transient", () => {
    expect(isTransient(new Error("boom"))).toBe(false);
    expect(isTransient(new TypeError("x is not a function"))).toBe(false);
    expect(isTransient(undefined)).toBe(false);
  });
});

describe("parseJson", () => {
  const raw = '{"text":"a\u0001b"}';

  it("rejects raw control characters unless lenient", () => {
    expect(() => parseJson(raw)).toThrow();
    expect(parseJson(raw, true)).toEqual({ text: "a b" });
  });
});

describe("getJson", () => {
  it("returns parsed JSON", async () => {
    stubFetch(json({ ok: 1 }));
    await expect(getJson("https://x.test/a", fast)).resolves.toEqual({
      ok: 1,
    });
  });

  it("parses leniently when asked", async () => {
    stubFetch(new Response('{"text":"a\u0002b"}'));
    await expect(
      getJson("https://x.test/a", { ...fast, lenient: true }),
    ).resolves.toEqual({ text: "a b" });
  });

  it("retries a 5xx, 429 or 408, then succeeds", async () => {
    const fetch = stubFetch(
      json({}, 503),
      json({}, 429),
      json({}, 408),
      json({ ok: 1 }),
    );
    await expect(getJson("https://x.test/a", fast)).resolves.toEqual({
      ok: 1,
    });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("retries a network error", async () => {
    const fetch = stubFetch(new TypeError("fetch failed"), json({ ok: 1 }));
    await expect(getJson("https://x.test/a", fast)).resolves.toEqual({
      ok: 1,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry another 4xx", async () => {
    const fetch = stubFetch(json({ error: "InvalidRequest" }, 400));
    const err = await getJson("https://x.test/a", fast).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.body).toContain("InvalidRequest");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after `retries` retries", async () => {
    const fetch = stubFetch(json({}, 500), json({}, 500), json({}, 500));
    await expect(
      getJson("https://x.test/a", { ...fast, retries: 2 }),
    ).rejects.toMatchObject({ status: 500 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("aborts a request after timeoutMs and retries it", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        calls++;
        if (calls === 2) return Promise.resolve(json({ ok: 1 }));
        // Hangs until the timeout signal fires.
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        });
      }),
    );
    await expect(
      getJson("https://x.test/a", { ...fast, timeoutMs: 20 }),
    ).resolves.toEqual({ ok: 1 });
    expect(calls).toBe(2);
  });

  it("fails with the timeout when retries run out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(init.signal?.reason),
            );
          }),
      ),
    );
    await expect(
      getJson("https://x.test/a", { ...fast, timeoutMs: 10, retries: 0 }),
    ).rejects.toMatchObject({ name: "TimeoutError" });
  });
});

describe("resolvePds", () => {
  it("maps did:plc and did:web to their DID document URLs", () => {
    expect(didDocumentUrl("did:plc:abc")).toBe(
      "https://plc.directory/did:plc:abc",
    );
    expect(didDocumentUrl("did:web:example.com")).toBe(
      "https://example.com/.well-known/did.json",
    );
    expect(didDocumentUrl("did:web:localhost%3A8080:u:alice")).toBe(
      "https://localhost:8080/u/alice/did.json",
    );
    expect(() => didDocumentUrl("did:key:z6")).toThrow(/unsupported/);
  });

  it("reads the #atproto_pds endpoint, strips the trailing slash, caches", async () => {
    const fetch = stubFetch(
      json({
        service: [
          { id: "#other", serviceEndpoint: "https://nope.test" },
          { id: "#atproto_pds", serviceEndpoint: "https://pds.test/" },
        ],
      }),
    );
    await expect(resolvePds("did:plc:cache1", fast)).resolves.toBe(
      "https://pds.test",
    );
    await expect(resolvePds("did:plc:cache1", fast)).resolves.toBe(
      "https://pds.test",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("https://plc.directory/did:plc:cache1");
  });

  it("accepts a fully qualified service id (did:web documents)", async () => {
    stubFetch(
      json({
        service: [
          {
            id: "did:web:me.test#atproto_pds",
            serviceEndpoint: "https://pds.me.test",
          },
        ],
      }),
    );
    await expect(resolvePds("did:web:me.test", fast)).resolves.toBe(
      "https://pds.me.test",
    );
  });

  it("fails without a PDS and does not cache the failure", async () => {
    const fetch = stubFetch(
      json({ service: [] }),
      json({ service: [{ id: "#atproto_pds", serviceEndpoint: "https://p" }] }),
    );
    await expect(resolvePds("did:plc:nopds", fast)).rejects.toThrow(/no PDS/);
    await expect(resolvePds("did:plc:nopds", fast)).resolves.toBe("https://p");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

// TIDs for 2026-01-01 and 2025-01-01 (microseconds << 10, base32-sortable).
const tid = (iso: string) => {
  const chars = "234567abcdefghijklmnopqrstuvwxyz";
  let n = (BigInt(Date.parse(iso)) * 1000n) << 10n;
  let out = "";
  for (let i = 0; i < 13; i++) {
    out = chars[Number(n & 31n)] + out;
    n >>= 5n;
  }
  return out;
};

describe("tidMs", () => {
  it("decodes a TID rkey and ignores other rkeys", () => {
    expect(tidMs(tid("2026-01-01T00:00:00Z"))).toBe(
      Date.parse("2026-01-01T00:00:00Z"),
    );
    expect(tidMs("self")).toBeNull();
  });
});

describe("listRecords", () => {
  const rec = (rkey: string) => ({
    uri: `at://did:plc:x/c.test/${rkey}`,
    cid: `cid-${rkey}`,
    value: { rkey },
  });
  const opts = { ...fast, pds: "https://pds.test" };

  it("follows the cursor until it runs out", async () => {
    const fetch = stubFetch(
      json({ records: [rec("a"), rec("b")], cursor: "c1" }),
      json({ records: [rec("c")] }),
    );
    const records = await listRecords("did:plc:x", "c.test", opts);
    expect(records.map((r) => r.value.rkey)).toEqual(["a", "b", "c"]);
    const second = new URL(String(fetch.mock.calls[1][0]));
    expect(second.pathname).toBe("/xrpc/com.atproto.repo.listRecords");
    expect(second.searchParams.get("repo")).toBe("did:plc:x");
    expect(second.searchParams.get("collection")).toBe("c.test");
    expect(second.searchParams.get("limit")).toBe("100");
    expect(second.searchParams.get("cursor")).toBe("c1");
  });

  it("stops on an empty page even with a cursor", async () => {
    const fetch = stubFetch(
      json({ records: [rec("a")], cursor: "c1" }),
      json({ records: [], cursor: "c2" }),
    );
    const records = await listRecords("did:plc:x", "c.test", opts);
    expect(records).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws at the page cap by default", async () => {
    stubFetch(
      json({ records: [rec("a")], cursor: "c1" }),
      json({ records: [rec("b")], cursor: "c2" }),
    );
    await expect(
      listRecords("did:plc:x", "c.test", { ...opts, maxPages: 2 }),
    ).rejects.toThrow("c.test: more than 2 pages");
  });

  it("returns what it read at the page cap with onPageCap: warn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubFetch(
      json({ records: [rec("a")], cursor: "c1" }),
      json({ records: [rec("b")], cursor: "c2" }),
    );
    const records = await listRecords("did:plc:x", "c.test", {
      ...opts,
      maxPages: 2,
      onPageCap: "warn",
    });
    expect(records).toHaveLength(2);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("stops at the first record older than `since`", async () => {
    const newer = tid("2026-06-01T00:00:00Z");
    const older = tid("2025-06-01T00:00:00Z");
    const fetch = stubFetch(
      json({ records: [rec(newer), rec("self"), rec(older)], cursor: "c1" }),
    );
    const records = await listRecords("did:plc:x", "c.test", {
      ...opts,
      since: "2026-01-01T00:00:00Z",
    });
    expect(records.map((r) => r.value.rkey)).toEqual([newer, "self"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stops before the first record stopWhen matches", async () => {
    stubFetch(json({ records: [rec("a"), rec("b"), rec("c")], cursor: "x" }));
    const records = await listRecords("did:plc:x", "c.test", {
      ...opts,
      stopWhen: (r) => r.value.rkey === "b",
    });
    expect(records.map((r) => r.value.rkey)).toEqual(["a"]);
  });

  it("resolves the PDS when none is given", async () => {
    const fetch = stubFetch(
      json({
        service: [{ id: "#atproto_pds", serviceEndpoint: "https://p.test" }],
      }),
      json({ records: [rec("a")] }),
    );
    await listRecords("did:plc:resolve-me", "c.test", fast);
    expect(String(fetch.mock.calls[1][0])).toMatch(
      /^https:\/\/p\.test\/xrpc\/com\.atproto\.repo\.listRecords\?/,
    );
  });
});

describe("getRecord", () => {
  it("returns the record and flags RecordNotFound", async () => {
    stubFetch(
      json({ uri: "at://did:plc:x/c.test/self", value: { a: 1 } }),
      json(
        { error: "RecordNotFound", message: "Could not locate record" },
        400,
      ),
    );
    const opts = { ...fast, pds: "https://pds.test" };
    await expect(
      getRecord("did:plc:x", "c.test", "self", opts),
    ).resolves.toMatchObject({ value: { a: 1 } });
    const err = await getRecord("did:plc:x", "c.test", "gone", opts).catch(
      (e) => e,
    );
    expect(isRecordNotFound(err)).toBe(true);
    expect(isRecordNotFound(new HttpError("u", 400, "Bad", "not json"))).toBe(
      false,
    );
    expect(isRecordNotFound(new HttpError("u", 500, "x", "{}"))).toBe(false);
  });
});

it("exports Guido's DID", () => {
  expect(GUIDO_DID).toMatch(/^did:plc:[a-z2-7]{24}$/);
});
