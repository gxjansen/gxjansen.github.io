/**
 * teal.fm listening data: Guido's scrobbles (`fm.teal.feed.play`) and the
 * "now playing" status (`fm.teal.actor.status`), read from his PDS without auth.
 *
 * Records are keyed by write time, not play time, and an old Last.fm history is
 * being imported alongside live plays. So "latest" cannot trust record order:
 * it reads the newest few pages, adds the snapshot's latest plays, and sorts
 * by `playedTime`. All-time top lists
 * need a full scan, which is too slow for a render; that lives in the daily
 * snapshot (scripts/snapshot-teal.mjs -> src/data/teal-stats.json).
 *
 * Wrapped so a network failure yields an empty result instead of breaking a
 * render or the build.
 */

import { formatRelativeTime } from "@singi-labs/sifa-sdk";
import type { ActivityItem } from "@data/homeContent";
import { tealStats } from "@data/listening";
import { GUIDO_DID, resolvePds } from "./pds/loader";

const PLAY_COLLECTION = "fm.teal.feed.play";
const STATUS_COLLECTION = "fm.teal.actor.status";

export const TEAL_PROFILE = "https://teal.fm/profile/gui.do";

/** Newest-by-write pages to read (100 records each) when picking the latest plays. */
const RECENT_PAGES = 3;

export interface Play {
  track: string;
  artists: string[];
  album?: string;
  /** MusicBrainz release id, when the scrobbler had one. */
  releaseMbId?: string;
  /** ISO 8601 */
  playedAt: string;
}

export interface Listening {
  /** Set only while the status record is unexpired and names a track. */
  nowPlaying: Play | null;
  /** Newest first by play time. */
  recent: Play[];
}

interface RawPlayValue {
  trackName?: string;
  artists?: { artistName?: string }[];
  releaseName?: string;
  releaseMbId?: string;
  playedTime?: string;
}

const clean = (s: unknown): string => (typeof s === "string" ? s.trim() : "");

/** A usable play from a record value, or null (no track, artist or valid time). */
export function toPlay(value: RawPlayValue | undefined): Play | null {
  const track = clean(value?.trackName);
  const artists = (value?.artists ?? [])
    .map((a) => clean(a?.artistName))
    .filter(Boolean);
  const playedMs = Date.parse(clean(value?.playedTime));
  if (!track || artists.length === 0 || Number.isNaN(playedMs)) return null;
  // Normalised so the same play from a record and from the snapshot is one key.
  const playedAt = new Date(playedMs).toISOString();
  return {
    track,
    artists,
    album: clean(value?.releaseName) || undefined,
    releaseMbId: clean(value?.releaseMbId).replace(/^mbid:/, "") || undefined,
    playedAt,
  };
}

/**
 * Newest `limit` plays by play time. Drops exact repeats (same track, artist
 * and time), which a re-run import can leave behind.
 */
export function latestPlays(plays: Play[], limit: number): Play[] {
  const seen = new Set<string>();
  return [...plays]
    .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
    .filter((p) => {
      const key = `${p.playedAt}\u0000${p.track}\u0000${p.artists[0]}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

/** The status record as a play, or null when nothing is playing right now. */
export function nowPlayingFrom(
  status:
    | {
        item?: RawPlayValue;
        time?: string;
        expiry?: string;
      }
    | undefined,
  now = Date.now(),
): Play | null {
  const expiry = Date.parse(status?.expiry ?? "");
  if (Number.isNaN(expiry) || expiry <= now) return null;
  return toPlay({
    ...status?.item,
    playedTime: status?.item?.playedTime ?? status?.time,
  });
}

async function getJson<T>(url: URL): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return (await res.json()) as T;
}

async function listUrl(
  collection: string,
  limit: number,
  cursor?: string,
): Promise<URL> {
  const pds = await resolvePds(GUIDO_DID);
  const url = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
  url.searchParams.set("repo", GUIDO_DID);
  url.searchParams.set("collection", collection);
  url.searchParams.set("limit", String(limit));
  if (cursor) url.searchParams.set("cursor", cursor);
  return url;
}

interface ListResponse<V> {
  records?: { value?: V }[];
  cursor?: string;
}

async function readRecentPlays(): Promise<Play[]> {
  const plays: Play[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < RECENT_PAGES; page++) {
    let body: ListResponse<RawPlayValue>;
    try {
      body = await getJson<ListResponse<RawPlayValue>>(
        await listUrl(PLAY_COLLECTION, 100, cursor),
      );
    } catch (err) {
      // Keep what earlier pages gave; only fail when there is nothing.
      if (plays.length === 0) throw err;
      break;
    }
    for (const r of body.records ?? []) {
      const play = toPlay(r.value);
      if (play) plays.push(play);
    }
    cursor = body.cursor;
    if (!cursor) break;
  }
  return plays;
}

async function readNowPlaying(): Promise<Play | null> {
  const body = await getJson<
    ListResponse<{ item?: RawPlayValue; time?: string; expiry?: string }>
  >(await listUrl(STATUS_COLLECTION, 1));
  return nowPlayingFrom(body.records?.[0]?.value);
}

/** The daily snapshot's latest plays, for when the PDS is too slow to wait for. */
export function snapshotListening(limit = 10): Listening {
  return { nowPlaying: null, recent: latestPlays(tealStats.recent, limit) };
}

export async function getListening(limit = 10): Promise<Listening> {
  const [recent, nowPlaying] = await Promise.all([
    readRecentPlays().catch(() => [] as Play[]),
    readNowPlaying().catch(() => null),
  ]);
  // The snapshot's latest plays cover live plays that the newest-records read
  // misses while an old history import is still writing (see the file header).
  const all = latestPlays([...recent, ...tealStats.recent], limit + 1);
  // The track playing now is scrobbled too; show it once.
  const earlier = nowPlaying
    ? all.filter(
        (p) =>
          !(
            p.track === nowPlaying.track &&
            p.artists[0] === nowPlaying.artists[0]
          ),
      )
    : all;
  return { nowPlaying, recent: earlier.slice(0, limit) };
}

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Cover Art Archive thumbnail for a play's release, or undefined without a
 * MusicBrainz id. Not every release has art; the image just fails to load.
 */
export function coverUrl(p: Pick<Play, "releaseMbId">): string | undefined {
  return p.releaseMbId && MBID.test(p.releaseMbId)
    ? `https://coverartarchive.org/release/${p.releaseMbId}/front-250`
    : undefined;
}

/** "Artist A, Artist B" */
export const artistLine = (p: Play): string => p.artists.join(", ");

/** "Artist · Album" for a feed row. */
function subLine(p: Play): string {
  return [artistLine(p), p.album].filter(Boolean).join(" · ");
}

export interface ListeningActivity {
  /** The track playing now, when there is one. Goes first in the feed. */
  now: ActivityItem[];
  /** The latest few plays, excluding the one playing now. */
  recent: ActivityItem[];
}

/** Listening rows for the homepage "Right now" feed. */
export async function getListeningActivity(
  limit = 3,
): Promise<ListeningActivity> {
  const { nowPlaying, recent } = await getListening(limit + 1);
  const now: ActivityItem[] = nowPlaying
    ? [
        {
          type: "listen",
          app: "teal",
          time: "now",
          kind: "Now playing",
          title: nowPlaying.track,
          sub: subLine(nowPlaying),
          url: TEAL_PROFILE,
        },
      ]
    : [];
  const earlier = nowPlaying
    ? recent.filter(
        (p) =>
          !(
            p.track === nowPlaying.track &&
            p.artists[0] === nowPlaying.artists[0]
          ),
      )
    : recent;
  return {
    now,
    recent: earlier.slice(0, limit).map((p) => ({
      type: "listen",
      app: "teal",
      time: formatRelativeTime(p.playedAt),
      kind: "Listened",
      title: p.track,
      sub: subLine(p),
      url: TEAL_PROFILE,
    })),
  };
}
