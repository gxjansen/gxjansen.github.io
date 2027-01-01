import { describe, it, expect, vi, beforeEach } from "vitest";
import sharp from "sharp";
import { ART_SIZE, podcastThumb, podcastThumbs } from "../podcastArt";

const png = () =>
  sharp({
    create: {
      width: 400,
      height: 300,
      channels: 3,
      background: { r: 200, g: 80, b: 40 },
    },
  })
    .png()
    .toBuffer();

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("podcastThumb", () => {
  it("returns a small square WebP data URI", async () => {
    const body = await png();
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array(body)));
    const uri = await podcastThumb("https://art.example/a.png", { fetchImpl });
    expect(uri).toMatch(/^data:image\/webp;base64,/);
    const out = Buffer.from(uri!.split(",")[1]!, "base64");
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([ART_SIZE, ART_SIZE]);
  });

  it("returns undefined when the download fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      podcastThumb("https://art.example/a.png", { fetchImpl }),
    ).resolves.toBeUndefined();
  });

  it("returns undefined on an HTTP error or a body that isn't an image", async () => {
    const notFound = vi.fn(async () => new Response("", { status: 404 }));
    const junk = vi.fn(async () => new Response("<html>"));
    expect(
      await podcastThumb("https://art.example/a", { fetchImpl: notFound }),
    ).toBeUndefined();
    expect(
      await podcastThumb("https://art.example/b", { fetchImpl: junk }),
    ).toBeUndefined();
  });
});

describe("podcastThumbs", () => {
  it("still returns one entry per episode when every download fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const thumbs = await podcastThumbs(
      ["https://a.example/1.jpg", undefined, "https://a.example/2.jpg"],
      { fetchImpl },
    );
    expect(thumbs).toEqual([undefined, undefined, undefined]);
  });

  it("downloads each URL once and keeps the order", async () => {
    const body = await png();
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array(body)));
    const thumbs = await podcastThumbs(
      ["https://a.example/1.jpg", "https://a.example/1.jpg", undefined],
      { fetchImpl },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(thumbs[0]).toMatch(/^data:image\/webp/);
    expect(thumbs[1]).toBe(thumbs[0]);
    expect(thumbs[2]).toBeUndefined();
  });
});
