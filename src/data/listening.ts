// Copy and period config shared by /music (HTML) and its Markdown version
// (/music.md). The stats come from src/data/teal-stats.json, the daily
// snapshot of Guido's teal.fm scrobbles.
import type { TealPeriod, TealStats } from "../../scripts/teal-aggregate.mjs";
import snapshot from "./teal-stats.json";

export const tealStats = snapshot as TealStats;

export const listeningIntro =
  "My listening history, taken from my teal.fm scrobbles on AT Protocol: the latest plays, and the artists, tracks and albums I play most.";

export type PeriodKey = "week" | "month" | "year" | "all";

export const PERIODS: {
  key: PeriodKey;
  label: string;
  stat: keyof TealStats["periods"];
}[] = [
  { key: "week", label: "This week", stat: "last7" },
  { key: "month", label: "This month", stat: "last30" },
  { key: "year", label: "This year", stat: "last365" },
  { key: "all", label: "All time", stat: "all" },
];

/**
 * The period named by a `?p=` value; anything unknown falls back to all time.
 * The windows are rolling (7, 30 and 365 days), not calendar weeks.
 */
export function resolvePeriod(value: string | null | undefined) {
  return PERIODS.find((p) => p.key === value) ?? PERIODS[3];
}

export function periodStats(
  stats: TealStats,
  period: (typeof PERIODS)[number],
): TealPeriod {
  return stats.periods[period.stat];
}
