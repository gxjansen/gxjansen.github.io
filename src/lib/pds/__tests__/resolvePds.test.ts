import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  GUIDO_DID,
  GUIDO_PDS_FALLBACK,
  resetPdsLoaderForTests,
  resolvePds,
} from "../loader";

const didDoc = (endpoint: string) =>
  new Response(
    JSON.stringify({
      service: [{ id: "#atproto_pds", serviceEndpoint: `${endpoint}/` }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

beforeEach(() => resetPdsLoaderForTests());
afterEach(() => vi.useRealTimers());

describe("resolvePds (render-time)", () => {
  it("reads the PDS from the DID document once and caches it", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request) =>
      didDoc("https://pds.example"),
    );
    expect(await resolvePds(GUIDO_DID, { fetchImpl })).toBe(
      "https://pds.example",
    );
    expect(await resolvePds(GUIDO_DID, { fetchImpl })).toBe(
      "https://pds.example",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      `https://plc.directory/${GUIDO_DID}`,
    );
  });

  it("falls back to the known host when PLC is unreachable, then retries later", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await resolvePds(GUIDO_DID, { fetchImpl })).toBe(GUIDO_PDS_FALLBACK);
    // Within the retry window: no new PLC request.
    expect(await resolvePds(GUIDO_DID, { fetchImpl })).toBe(GUIDO_PDS_FALLBACK);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5 * 60_000 + 1);
    const ok = vi.fn(async () => didDoc("https://moved.example"));
    expect(await resolvePds(GUIDO_DID, { fetchImpl: ok })).toBe(
      "https://moved.example",
    );
  });

  it("falls back on a DID document without a PDS", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ service: [] })),
    );
    expect(await resolvePds(GUIDO_DID, { fetchImpl })).toBe(GUIDO_PDS_FALLBACK);
  });

  it("throws for another DID without a fallback", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      resolvePds("did:plc:someoneelse", { fetchImpl }),
    ).rejects.toThrow();
    expect(
      await resolvePds("did:plc:someoneelse", {
        fetchImpl,
        fallback: "https://other.example",
      }),
    ).toBe("https://other.example");
  });
});
