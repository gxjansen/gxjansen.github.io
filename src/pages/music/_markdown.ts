// Markdown version of /music, served on demand at /music.md and
// /music/index.md (the path the markdown-negotiation edge function fetches
// for Accept: text/markdown). Same data as the page: the latest plays live,
// the top lists from the daily snapshot.
import type { APIRoute } from "astro";
import { getListening, TEAL_PROFILE } from "../../lib/teal";
import {
  PERIODS,
  listeningIntro,
  periodStats,
  tealStats,
} from "@data/listening";
import {
  LIVE_MD_HEADERS,
  listeningMarkdown,
  mdText,
  topListsMarkdown,
} from "../../lib/liveMarkdown";

export const GET: APIRoute = async () => {
  const { nowPlaying, recent } = await getListening(20);
  const periods = PERIODS.map((p) => {
    const stats = periodStats(tealStats, p);
    return `## Most played: ${p.label}\n\n${stats.plays} plays.\n\n${topListsMarkdown(stats)}`;
  });
  const body = [
    "# Music",
    mdText(listeningIntro),
    `_Latest plays live from [teal.fm](${TEAL_PROFILE}) as of ${new Date().toISOString()}. Top lists are a snapshot of ${tealStats.asOf}, refreshed daily._`,
    `## Latest listens\n\n${listeningMarkdown(nowPlaying, recent)}`,
    ...periods,
  ]
    .map((section) => section.trim())
    .join("\n\n");

  return new Response(`${body}\n`, { headers: LIVE_MD_HEADERS });
};
