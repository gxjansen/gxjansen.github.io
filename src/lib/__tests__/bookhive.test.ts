import { describe, it, expect, vi } from "vitest";
import { catalogLookup } from "../bookhive";

const catalogRecord = (genres: string[]) =>
  new Response(JSON.stringify({ value: { genres, cover: "https://c/x.jpg" } }));

describe("catalogLookup", () => {
  it("returns genres and cover from the catalog", async () => {
    const fetchImpl = vi.fn(async () => catalogRecord(["history"]));
    const lookup = catalogLookup(2, fetchImpl);
    await expect(lookup("bk_1")).resolves.toEqual({
      genres: ["history"],
      cover: "https://c/x.jpg",
    });
  });

  it("skips books without a hive id", async () => {
    const fetchImpl = vi.fn();
    await expect(catalogLookup(2, fetchImpl)()).resolves.toEqual({
      genres: [],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("keeps at most `concurrency` catalog requests in flight", async () => {
    let running = 0;
    let peak = 0;
    const fetchImpl = vi.fn(async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return catalogRecord([]);
    });
    const lookup = catalogLookup(3, fetchImpl);
    await Promise.all(Array.from({ length: 10 }, (_, i) => lookup(`bk_${i}`)));
    expect(fetchImpl).toHaveBeenCalledTimes(10);
    expect(peak).toBe(3);
  });

  it("stops calling a catalog that fails at the network level", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    const lookup = catalogLookup(1, fetchImpl);
    const results = await Promise.all(
      ["bk_1", "bk_2", "bk_3"].map((id) => lookup(id)),
    );
    expect(results).toEqual([{ genres: [] }, { genres: [] }, { genres: [] }]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("treats an HTTP error as a gap for that book only", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 404 }))
      .mockResolvedValueOnce(catalogRecord(["fiction"]));
    const lookup = catalogLookup(1, fetchImpl);
    expect(await lookup("bk_1")).toEqual({ genres: [] });
    expect((await lookup("bk_2")).genres).toEqual(["fiction"]);
  });
});
