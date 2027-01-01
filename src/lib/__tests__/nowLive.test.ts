import { describe, it, expect, vi, beforeEach } from "vitest";

const never = <T>() => new Promise<T>(() => {});

vi.mock("../sifaActivity", () => ({ getActivity: vi.fn() }));
vi.mock("../bookhive", () => ({ getReading: vi.fn() }));
vi.mock("../grainPhotos", () => ({ getPhotoGalleries: vi.fn() }));
vi.mock("../teal", () => ({
  getListening: vi.fn(),
  snapshotListening: vi.fn(() => ({ nowPlaying: null, recent: ["snap"] })),
}));

const { getActivity } = await import("../sifaActivity");
const { getReading } = await import("../bookhive");
const { getPhotoGalleries } = await import("../grainPhotos");
const { getListening } = await import("../teal");
const { getNowLive } = await import("../nowLive");
const { activitySeed } = await import("@data/homeContent");

const reading = { active: [{ title: "A" }], recent: [] };

beforeEach(() => {
  vi.mocked(getActivity).mockResolvedValue([{ type: "post" }] as never);
  vi.mocked(getReading).mockResolvedValue(reading as never);
  vi.mocked(getPhotoGalleries).mockResolvedValue([{ rkey: "g" }] as never);
  vi.mocked(getListening).mockResolvedValue({
    nowPlaying: null,
    recent: ["live"],
  } as never);
});

describe("getNowLive", () => {
  it("returns every section when all sources answer", async () => {
    const data = await getNowLive({ photos: 3, listening: 3, deadlineMs: 50 });
    expect(data.activity).toEqual([{ type: "post" }]);
    expect(data.reading).toBe(reading);
    expect(data.photos).toEqual([{ rkey: "g" }]);
    expect(data.listening.recent).toEqual(["live"]);
  });

  it("drops only the section whose source misses the deadline", async () => {
    vi.mocked(getReading).mockReturnValue(never());
    vi.mocked(getListening).mockReturnValue(never());
    const data = await getNowLive({ photos: 3, listening: 3, deadlineMs: 30 });
    expect(data.reading).toEqual({ active: [], recent: [] });
    expect(data.listening.recent).toEqual(["snap"]);
    expect(data.activity).toEqual([{ type: "post" }]);
    expect(data.photos).toEqual([{ rkey: "g" }]);
  });

  it("uses the seeded activity when Sifa is too slow", async () => {
    vi.mocked(getActivity).mockReturnValue(never());
    const data = await getNowLive({ photos: 3, listening: 3, deadlineMs: 30 });
    expect(data.activity).toBe(activitySeed);
  });
});
