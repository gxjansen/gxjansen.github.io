import { describe, expect, it } from "vitest";
import {
  coverUrl,
  latestPlays,
  nowPlayingFrom,
  toPlay,
  type Play,
} from "../teal";
import { listeningMarkdown, topListsMarkdown } from "../liveMarkdown";
import {
  aggregate,
  norm,
  toPlay as toStatPlay,
} from "../../../scripts/teal-aggregate.mjs";

const play = (track: string, playedAt: string, artist = "Artist"): Play => ({
  track,
  artists: [artist],
  playedAt,
});

describe("toPlay", () => {
  it("maps a record value", () => {
    expect(
      toPlay({
        trackName: " Song ",
        artists: [{ artistName: "A" }, { artistName: "B" }],
        releaseName: "Album",
        playedTime: "2026-12-01T10:00:00.000Z",
      }),
    ).toEqual({
      track: "Song",
      artists: ["A", "B"],
      album: "Album",
      playedAt: "2026-12-01T10:00:00.000Z",
    });
  });

  it("rejects plays without track, artist or a valid time", () => {
    const ok = {
      trackName: "S",
      artists: [{ artistName: "A" }],
      playedTime: "2026-12-01T10:00:00Z",
    };
    expect(toPlay({ ...ok, trackName: "" })).toBeNull();
    expect(toPlay({ ...ok, artists: [] })).toBeNull();
    expect(toPlay({ ...ok, playedTime: "nope" })).toBeNull();
    expect(toPlay(undefined)).toBeNull();
  });
});

describe("latestPlays", () => {
  it("sorts by play time, not input order, and caps at the limit", () => {
    const out = latestPlays(
      [
        play("old import", "2015-10-11T16:50:45Z"),
        play("live", "2026-12-03T15:54:06Z"),
        play("mid", "2026-12-01T09:00:00Z"),
      ],
      2,
    );
    expect(out.map((p) => p.track)).toEqual(["live", "mid"]);
  });

  it("keeps one play when a record and the snapshot both carry it", () => {
    const fromRecord = toPlay({
      trackName: "Same",
      artists: [{ artistName: "A" }],
      playedTime: "2026-12-03T15:54:06Z",
    });
    const fromSnapshot = play("Same", "2026-12-03T15:54:06.000Z", "A");
    expect(latestPlays([fromRecord!, fromSnapshot], 5)).toHaveLength(1);
  });

  it("drops exact repeats", () => {
    const p = play("Same", "2026-12-03T15:54:06Z");
    expect(latestPlays([p, { ...p }], 5)).toHaveLength(1);
  });
});

describe("nowPlayingFrom", () => {
  const now = Date.parse("2026-12-03T16:00:00Z");
  const item = { trackName: "Song", artists: [{ artistName: "A" }] };

  it("returns the track while the status is unexpired", () => {
    const p = nowPlayingFrom(
      { item, time: "2026-12-03T15:58:00Z", expiry: "2026-12-03T16:02:00Z" },
      now,
    );
    expect(p?.track).toBe("Song");
    expect(p?.playedAt).toBe("2026-12-03T15:58:00.000Z");
  });

  it("returns null when expired, empty or missing", () => {
    expect(
      nowPlayingFrom(
        { item, time: "2026-12-03T15:00:00Z", expiry: "2026-12-03T15:04:00Z" },
        now,
      ),
    ).toBeNull();
    expect(
      nowPlayingFrom(
        {
          item: { trackName: "", artists: [] },
          time: "2026-12-03T16:03:26Z",
          expiry: "2026-12-03T16:30:00Z",
        },
        now,
      ),
    ).toBeNull();
    expect(nowPlayingFrom(undefined, now)).toBeNull();
  });
});

describe("aggregate", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  const plays = [
    {
      artist: "Daft Punk ",
      track: "One More Time",
      album: "Discovery",
      at: "2026-12-01T10:00:00Z",
    },
    {
      artist: "daft punk",
      track: "one more time",
      album: "Discovery",
      at: "2015-05-01T10:00:00Z",
    },
    {
      artist: "Moby",
      track: "Porcelain",
      album: "Play",
      at: "2015-06-01T10:00:00Z",
    },
    {
      artist: "Moby",
      track: "Future",
      album: undefined,
      at: "2030-01-01T00:00:00Z",
    },
  ]
    .map((p) =>
      toStatPlay({
        trackName: p.track,
        artists: [{ artistName: p.artist }],
        releaseName: p.album,
        playedTime: p.at,
      }),
    )
    .filter((p) => p !== null);

  it("merges names that differ only in case and spacing", () => {
    const s = aggregate(plays, now);
    expect(norm("Daft  Punk ")).toBe("daft punk");
    expect(s.periods.all.artists[0]).toMatchObject({
      name: "Daft Punk",
      plays: 2,
    });
    expect(s.periods.all.tracks[0].plays).toBe(2);
    expect(s.periods.all.albums[0]).toMatchObject({
      name: "Discovery",
      plays: 2,
    });
  });

  it("keeps a release id on top tracks and albums for cover art", () => {
    const withId = toStatPlay({
      trackName: "Porcelain",
      artists: [{ artistName: "Moby" }],
      releaseName: "Play",
      releaseMbId: "mbid:153d6956-15d3-4eee-a601-fb963f6cd8ea",
      playedTime: "2015-07-01T10:00:00Z",
    })!;
    const s = aggregate([...plays, withId], now);
    const track = s.periods.all.tracks.find((t) => t.name === "Porcelain");
    const album = s.periods.all.albums.find((a) => a.name === "Play");
    expect(track?.releaseMbId).toBe("153d6956-15d3-4eee-a601-fb963f6cd8ea");
    expect(album?.releaseMbId).toBe("153d6956-15d3-4eee-a601-fb963f6cd8ea");
  });

  it("counts a repeated scrobble once", () => {
    const dup = toStatPlay({
      trackName: "Porcelain",
      artists: [{ artistName: "Moby" }],
      playedTime: "2015-06-01T10:00:00Z",
    })!;
    const s = aggregate([...plays, dup], now);
    expect(s.totalPlays).toBe(3);
    expect(
      s.periods.all.tracks.find((t) => t.name === "Porcelain")?.plays,
    ).toBe(1);
  });

  it("discards plays dated in the future and windows the periods", () => {
    const s = aggregate(plays, now);
    expect(s.totalPlays).toBe(3);
    expect(s.lastPlay).toBe("2026-12-01T10:00:00.000Z");
    expect(s.periods.last30.plays).toBe(1);
    expect(s.periods.last365.plays).toBe(1);
    expect(s.periods.last7.plays).toBe(1);
    expect(s.recent.map((p) => p.track)).toEqual([
      "One More Time",
      "Porcelain",
      "one more time",
    ]);
    expect(s.years).toEqual([
      { year: 2015, count: 2 },
      { year: 2026, count: 1 },
    ]);
  });
});

describe("listening Markdown", () => {
  it("lists the now-playing track first, escaped", () => {
    const md = listeningMarkdown(play("Now *Song*", "2026-12-03T16:00:00Z"), [
      play("Before", "2026-12-03T15:00:00Z"),
    ]);
    expect(md.indexOf("Now playing")).toBeLessThan(md.indexOf("Before"));
    expect(md).toContain("Now \\*Song\\*");
  });

  it("says so when there are no plays", () => {
    expect(listeningMarkdown(null, [])).toContain("No recent plays");
  });

  it("numbers the top lists with plays", () => {
    const md = topListsMarkdown({
      plays: 3,
      artists: [{ name: "Moby", plays: 3 }],
      tracks: [{ name: "Porcelain", artist: "Moby", plays: 2 }],
      albums: [],
    });
    expect(md).toContain("1. Moby · 3 plays");
    expect(md).toContain("1. Porcelain by Moby · 2 plays");
  });
});

describe("coverUrl", () => {
  it("builds a Cover Art Archive URL from a release id, else nothing", () => {
    const withId = toPlay({
      trackName: "S",
      artists: [{ artistName: "A" }],
      releaseMbId: "mbid:153d6956-15d3-4eee-a601-fb963f6cd8ea",
      playedTime: "2026-12-01T10:00:00Z",
    })!;
    expect(coverUrl(withId)).toBe(
      "https://coverartarchive.org/release/153d6956-15d3-4eee-a601-fb963f6cd8ea/front-250",
    );
    expect(coverUrl({ ...withId, releaseMbId: "../evil" })).toBeUndefined();
    expect(coverUrl({ ...withId, releaseMbId: undefined })).toBeUndefined();
  });
});
