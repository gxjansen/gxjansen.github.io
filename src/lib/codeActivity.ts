/**
 * Code activity for the /now Code card and the homepage feed: Guido's work on
 * GitHub and Tangled, Singi Labs included (that is all Guido too).
 *
 * Sifa's activity feed only sees records in Guido's own PDS: repo creations,
 * issues and pull requests. Git pushes never land there, and Singi Labs repos
 * live under other accounts, so this reads the hosts directly:
 *
 * - GitHub: the public events of `gxjansen` (one request). Covers his own
 *   repos, the singi-labs org and anything else he contributes to. Event
 *   payloads no longer carry commit lists or PR titles, so GitHub rows count
 *   pushes and pull requests per repo.
 * - Tangled: every repo declared by gui.do and singi.dev
 *   (`org.tangled.repo.declaration` in their PDS), then each repo's Atom feed
 *   on tangled.org, which lists commits and pull requests with messages.
 *
 * One row per repo, newest first. Wrapped so any upstream failure yields
 * fewer rows (or none) instead of breaking a render or the build.
 */

import { formatRelativeTime } from "@singi-labs/sifa-sdk";
import type { ActivityItem } from "@data/homeContent";

const GITHUB_USER = "gxjansen";
const TANGLED = "https://tangled.org";
const TANGLED_OWNERS = [
  { did: "did:plc:45uheisi25szrjvjurfpritx", handle: "gui.do" },
  { did: "did:plc:gcblippaijxxvzdcks3wfobh", handle: "singi.dev" },
];
/** Owner shown in the row; Guido's own account shows none. */
const OWNER_LABEL: Record<string, string> = {
  gxjansen: "",
  "gui.do": "",
  "singi-labs": "Singi Labs",
  "singi.dev": "Singi Labs",
};
/** Counts in the row label cover this window. */
const WINDOW_DAYS = 7;
const TIMEOUT_MS = 6000;

export interface CodeRow {
  /** Newest activity in the repo (ms since epoch). */
  at: number;
  item: ActivityItem;
}

const ownerLabel = (owner: string) => OWNER_LABEL[owner] ?? owner;

async function getJson(url: string, headers?: HeadersInit): Promise<unknown> {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res.json();
}

// ── GitHub ────────────────────────────────────────────────────────────────

export interface GitHubEvent {
  type: string;
  created_at: string;
  repo: { name: string };
  payload?: {
    action?: string;
    ref_type?: string;
    number?: number;
    pull_request?: { number?: number };
  };
}

/** "N commits, M PRs/wk" (last 7 days), or null when nothing is that recent. A
 *  source cut off inside the week (feeds and event pages stop at 100
 *  entries) gets "+" on each count: the real numbers are higher. */
function weekLabel(
  counts: [number, string, string?][],
  truncated: boolean,
): string | null {
  const parts = counts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => {
      const word = n === 1 && !truncated ? one : (many ?? `${one}s`);
      return `${n}${truncated ? "+" : ""} ${word}`;
    });
  return parts.length ? `${parts.join(", ")}/wk` : null;
}

const LATEST_LABEL = {
  push: "Pushed code",
  pr: "Worked on a PR",
  repo: "Created the repo",
} as const;

/** One row per repo from public events (newest first). `truncated` means the
 *  events stop inside the week, so the counts are lower bounds. Pure, for
 *  tests. */
export function githubRows(
  events: GitHubEvent[],
  truncated = false,
  now = Date.now(),
): CodeRow[] {
  const cutoff = now - WINDOW_DAYS * 86_400_000;
  const repos = new Map<
    string,
    {
      at: number;
      latest: keyof typeof LATEST_LABEL;
      pushes: number;
      prs: Set<number>;
    }
  >();
  for (const e of events) {
    const at = Date.parse(e.created_at);
    if (Number.isNaN(at)) continue;
    const kind =
      e.type === "PushEvent"
        ? "push"
        : e.type === "PullRequestEvent"
          ? "pr"
          : e.type === "CreateEvent" && e.payload?.ref_type === "repository"
            ? "repo"
            : null;
    if (!kind) continue;

    const r = repos.get(e.repo.name) ?? {
      at: 0,
      latest: kind,
      pushes: 0,
      prs: new Set<number>(),
    };
    if (at > r.at) {
      r.at = at;
      r.latest = kind;
    }
    if (at >= cutoff) {
      if (kind === "push") r.pushes++;
      const n = e.payload?.number ?? e.payload?.pull_request?.number;
      if (kind === "pr" && n != null) r.prs.add(n);
    }
    repos.set(e.repo.name, r);
  }

  return [...repos].map(([full, r]) => {
    const [owner, name] = full.split("/");
    const week = weekLabel(
      [
        [r.prs.size, "PR"],
        [r.pushes, "push", "pushes"],
      ],
      truncated,
    );
    return {
      at: r.at,
      item: {
        type: "code",
        app: "github",
        time: formatRelativeTime(new Date(r.at).toISOString()),
        kind: week ?? LATEST_LABEL[r.latest],
        title: name,
        sub: ownerLabel(owner) || undefined,
        url: `https://github.com/${full}`,
      },
    };
  });
}

// Events per page, and pages to read. A busy week is more than one page;
// GitHub serves at most 300 events.
const GITHUB_PAGE = 100;
const GITHUB_PAGES = 3;

async function githubActivity(): Promise<CodeRow[]> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "gui.do",
  };
  // Optional: without a token GitHub allows 60 requests an hour per IP,
  // shared with everything else on the same Netlify egress.
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  const cutoff = Date.now() - WINDOW_DAYS * 86_400_000;
  const events: GitHubEvent[] = [];
  // Read pages until one ends before the week, is short, or the cap is hit.
  let truncated = false;
  for (let page = 1; page <= GITHUB_PAGES; page++) {
    const batch = (await getJson(
      `https://api.github.com/users/${GITHUB_USER}/events/public` +
        `?per_page=${GITHUB_PAGE}&page=${page}`,
      headers,
    )) as GitHubEvent[];
    if (!Array.isArray(batch)) break;
    events.push(...batch);
    const oldest = Date.parse(batch.at(-1)?.created_at ?? "");
    const more = batch.length >= GITHUB_PAGE && oldest >= cutoff;
    if (!more) break;
    truncated = page === GITHUB_PAGES;
  }
  return githubRows(events, truncated);
}

// ── Tangled ───────────────────────────────────────────────────────────────

export interface FeedEntry {
  kind: "commit" | "pr" | "other";
  /** First line of the commit message or the PR title. */
  message: string;
  link: string;
  at: number;
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

const tagText = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!m) return "";
  const cdata = m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1] : decode(m[1]);
};

/** Entries of a tangled.org repo Atom feed. Pure, for tests. */
export function parseTangledFeed(xml: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const at = Date.parse(tagText(entry, "updated"));
    if (Number.isNaN(at)) continue;
    // Titles read "[Commit 66c65fa] message" or "[PR] title".
    const title = tagText(entry, "title").trim().split("\n")[0].trim();
    const m = title.match(/^\[(Commit|PR)\b[^\]]*\]\s*(.*)$/);
    out.push({
      kind: m?.[1] === "Commit" ? "commit" : m?.[1] === "PR" ? "pr" : "other",
      message: (m?.[2] ?? title).trim(),
      link: entry.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? "",
      at,
    });
  }
  return out;
}

/** One row from a repo's feed entries, or null when it has none. */
export function tangledRow(
  owner: string,
  name: string,
  entries: FeedEntry[],
  now = Date.now(),
  feedSize = 100,
): CodeRow | null {
  if (!entries.length) return null;
  const cutoff = now - WINDOW_DAYS * 86_400_000;
  const latest = entries.reduce((a, b) => (b.at > a.at ? b : a));
  const oldest = Math.min(...entries.map((e) => e.at));
  const recent = entries.filter((e) => e.at >= cutoff);
  const week = weekLabel(
    [
      [recent.filter((e) => e.kind === "commit").length, "commit"],
      [recent.filter((e) => e.kind === "pr").length, "PR"],
    ],
    entries.length >= feedSize && oldest >= cutoff,
  );
  const label = ownerLabel(owner);
  return {
    at: latest.at,
    item: {
      type: "code",
      app: "tangled",
      time: formatRelativeTime(new Date(latest.at).toISOString()),
      kind:
        week ?? (latest.kind === "pr" ? LATEST_LABEL.pr : LATEST_LABEL.push),
      title: name,
      sub: [label, latest.message].filter(Boolean).join(" · ") || undefined,
      url: `${TANGLED}/${owner}/${name}`,
    },
  };
}

async function pdsFor(did: string): Promise<string> {
  const doc = (await getJson(`https://plc.directory/${did}`)) as {
    service?: { id: string; serviceEndpoint: string }[];
  };
  const pds = doc.service?.find(
    (s) => s.id === "#atproto_pds",
  )?.serviceEndpoint;
  if (!pds) throw new Error(`no PDS for ${did}`);
  return pds.replace(/\/$/, "");
}

/** Repo names an owner declared on Tangled (record key = repo name). */
async function declaredRepos(did: string): Promise<string[]> {
  const pds = await pdsFor(did);
  const data = (await getJson(
    `${pds}/xrpc/com.atproto.repo.listRecords?repo=${did}` +
      `&collection=org.tangled.repo.declaration&limit=100`,
  )) as { records?: { uri: string }[] };
  return (data.records ?? [])
    .map((r) => r.uri.split("/").pop() ?? "")
    .filter(Boolean);
}

async function tangledActivity(): Promise<CodeRow[]> {
  const repos = (
    await Promise.all(
      TANGLED_OWNERS.map(async (o) =>
        (await declaredRepos(o.did).catch(() => [])).map((name) => ({
          owner: o.handle,
          name,
        })),
      ),
    )
  ).flat();
  const rows = await Promise.all(
    repos.map(async ({ owner, name }) => {
      try {
        const res = await fetch(`${TANGLED}/${owner}/${name}/feed.atom`, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) return null;
        return tangledRow(owner, name, parseTangledFeed(await res.text()));
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((r): r is CodeRow => r !== null);
}

// ── Merged ────────────────────────────────────────────────────────────────

/**
 * Rows from both hosts, newest first, one per repo name: a repo mirrored on
 * both keeps whichever side moved last. Never throws.
 */
export function mergeRows(rows: CodeRow[], limit: number): CodeRow[] {
  const byName = new Map<string, CodeRow>();
  for (const r of rows) {
    const key = (r.item.title ?? "").toLowerCase();
    const seen = byName.get(key);
    if (!seen || r.at > seen.at) byName.set(key, r);
  }
  return [...byName.values()].sort((a, b) => b.at - a.at).slice(0, limit);
}

export async function getCodeActivity(limit = 12): Promise<CodeRow[]> {
  const [github, tangled] = await Promise.all([
    githubActivity().catch(() => []),
    tangledActivity().catch(() => []),
  ]);
  return mergeRows([...github, ...tangled], limit);
}
