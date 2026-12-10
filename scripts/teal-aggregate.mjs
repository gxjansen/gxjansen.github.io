// Aggregates teal.fm plays (fm.teal.feed.play records) into the top lists that
// /music shows. Pure: scripts/snapshot-teal.mjs fetches the records and
// writes the result to src/data/teal-stats.json; src/lib/__tests__ covers this.

export const TOP_N = 25;
export const RECENT_N = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Lowercased, whitespace-collapsed key so "Daft Punk " and "daft punk" match. */
export function norm(s) {
  return String(s ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reduces a raw record value to the fields the stats use, or null when it is
 * not a usable play (no track, no artist or no valid play time).
 */
export function toPlay(value) {
  const track = String(value?.trackName ?? "").trim();
  const artists = (value?.artists ?? [])
    .map((a) => String(a?.artistName ?? "").trim())
    .filter(Boolean);
  const playedAt = Date.parse(value?.playedTime ?? "");
  if (!track || artists.length === 0 || Number.isNaN(playedAt)) return null;
  const album = String(value?.releaseName ?? "").trim();
  const mbid = String(value?.releaseMbId ?? "")
    .replace(/^mbid:/, "")
    .trim();
  return {
    track,
    artists,
    album: album || undefined,
    releaseMbId: mbid || undefined,
    playedAt,
  };
}

/** Counts one play; keeps the first MusicBrainz release id seen, for cover art. */
function bump(map, key, make, releaseMbId) {
  const hit = map.get(key);
  if (hit) {
    hit.plays += 1;
    if (releaseMbId && !hit.releaseMbId) hit.releaseMbId = releaseMbId;
  } else {
    map.set(key, {
      ...make(),
      ...(releaseMbId ? { releaseMbId } : {}),
      plays: 1,
    });
  }
}

function top(map) {
  return [...map.values()]
    .sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name))
    .slice(0, TOP_N);
}

/** Top artists, tracks and albums for the plays that pass `inWindow`. */
function periodStats(plays, inWindow) {
  const artists = new Map();
  const tracks = new Map();
  const albums = new Map();
  let count = 0;
  for (const p of plays) {
    if (!inWindow(p.playedAt)) continue;
    count += 1;
    const lead = p.artists[0];
    for (const name of p.artists) {
      bump(artists, norm(name), () => ({ name }));
    }
    bump(
      tracks,
      `${norm(p.track)}\u0000${norm(lead)}`,
      () => ({ name: p.track, artist: lead }),
      p.releaseMbId,
    );
    if (p.album) {
      bump(
        albums,
        `${norm(p.album)}\u0000${norm(lead)}`,
        () => ({ name: p.album, artist: lead }),
        p.releaseMbId,
      );
    }
  }
  return {
    plays: count,
    artists: top(artists),
    tracks: top(tracks),
    albums: top(albums),
  };
}

/**
 * @param plays output of toPlay()
 * @param now reference time; plays after now + 1 day are discarded as bad data
 */
export function aggregate(plays, now = new Date()) {
  const nowMs = now.getTime();
  // Exact repeats (same time, track and lead artist) come from a re-run import.
  const seen = new Set();
  const valid = plays.filter((p) => {
    if (p.playedAt > nowMs + DAY_MS) return false;
    const key = `${p.playedAt}\u0000${norm(p.track)}\u0000${norm(p.artists[0])}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const perYear = new Map();
  let first = Infinity;
  let last = -Infinity;
  for (const p of valid) {
    const y = new Date(p.playedAt).getUTCFullYear();
    perYear.set(y, (perYear.get(y) ?? 0) + 1);
    first = Math.min(first, p.playedAt);
    last = Math.max(last, p.playedAt);
  }

  // Newest plays by play time. /music merges these with the newest records
  // it reads live: while an old history is being imported, live plays are
  // buried among thousands of records with old play times.
  const recent = [...valid]
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, RECENT_N)
    .map((p) => ({
      track: p.track,
      artists: p.artists,
      ...(p.album ? { album: p.album } : {}),
      ...(p.releaseMbId ? { releaseMbId: p.releaseMbId } : {}),
      playedAt: new Date(p.playedAt).toISOString(),
    }));

  return {
    asOf: now.toISOString().slice(0, 10),
    totalPlays: valid.length,
    firstPlay: valid.length ? new Date(first).toISOString() : null,
    lastPlay: valid.length ? new Date(last).toISOString() : null,
    recent,
    years: [...perYear.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, count]) => ({ year, count })),
    periods: {
      all: periodStats(valid, () => true),
      last7: periodStats(valid, (t) => t > nowMs - 7 * DAY_MS),
      last365: periodStats(valid, (t) => t > nowMs - 365 * DAY_MS),
      last30: periodStats(valid, (t) => t > nowMs - 30 * DAY_MS),
    },
  };
}
