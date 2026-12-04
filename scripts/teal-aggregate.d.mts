export const TOP_N: number;
export const RECENT_N: number;
export interface TealPlay {
  track: string;
  artists: string[];
  album?: string;
  releaseMbId?: string;
  playedAt: number;
}
export interface TealTop {
  name: string;
  artist?: string;
  /** MusicBrainz release id of a play of it, for cover art. */
  releaseMbId?: string;
  plays: number;
}
export interface TealPeriod {
  plays: number;
  artists: TealTop[];
  tracks: TealTop[];
  albums: TealTop[];
}
export interface TealStats {
  asOf: string;
  totalPlays: number;
  firstPlay: string | null;
  lastPlay: string | null;
  recent: {
    track: string;
    artists: string[];
    album?: string;
    releaseMbId?: string;
    playedAt: string;
  }[];
  years: { year: number; count: number }[];
  periods: {
    all: TealPeriod;
    last365: TealPeriod;
    last30: TealPeriod;
    last7: TealPeriod;
  };
}
export function norm(s: unknown): string;
export function toPlay(value: unknown): TealPlay | null;
export function aggregate(plays: TealPlay[], now?: Date): TealStats;
