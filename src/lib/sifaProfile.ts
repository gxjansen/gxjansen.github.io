/**
 * Live CV data from the Sifa profile (a portable, AT Protocol-native profile).
 * Fetches gui.do's aggregated profile via @singi-labs/sifa-sdk and
 * normalizes it for the /cv page. On failure it uses the last good copy from
 * the build cache, or a minimal representative set when there is none, with a
 * loud build warning either way (see getCV). Never throws.
 */
import type { LocationValue } from "@singi-labs/sifa-sdk";
import { getHonorKindLabel } from "@singi-labs/sifa-sdk";
import { fetchProfile } from "@singi-labs/sifa-sdk/query/fetchers";
import { format } from "date-fns";
import * as path from "node:path";
import {
  allowShrinkFromEnv,
  isSuspiciousShrink,
} from "../../scripts/pds-shrink.mjs";
import {
  defaultCacheDir,
  readCache,
  recordFallback,
  warnLoudly,
  writeCache,
} from "./pds/loader";

type SifaProfile = NonNullable<Awaited<ReturnType<typeof fetchProfile>>>;
/** Where the CV data came from this build. */
export type CvSource = "live" | "cache" | "fallback";

export interface CvExperience {
  title: string;
  // Optional in the SDK: a position can name its organisation via entityName only.
  company?: string;
  description?: string;
  period: string;
  location?: string;
}
export interface CvEducation {
  institution: string;
  detail?: string;
  period: string;
}
export interface CvProject {
  name: string;
  description?: string;
  url?: string;
  period: string;
}
export interface CvCertification {
  name: string;
  issuingOrg?: string;
  date: string;
  credentialUrl?: string;
}
export interface CvVolunteering {
  organization: string;
  role?: string;
  cause?: string;
  description?: string;
  period: string;
}
export interface CvAward {
  title: string;
  issuer?: string;
  description?: string;
  date: string;
  /** Label for kinds worth showing next to the title (only "Nominated" for now). */
  kindLabel?: string;
  links: { url: string; label: string }[];
}
export interface CvLanguage {
  language: string;
  proficiency?: string;
}
/** A rendered block from a free-text field: a paragraph or a bullet list. */
export type RichBlock =
  { type: "p"; text: string } | { type: "ul"; items: string[] };

// Markers Sifa text uses for bullets: → ✭ ★ ☆ ✦ • ▪ ● » plus - * –.
const BULLET = /^[→✭★☆✦•▪●»\-*–]\s+/u;

/**
 * Parse a free-text field (Sifa about / position descriptions) into paragraphs
 * and bullet lists. Blank lines separate paragraphs; lines that open with a
 * bullet marker become list items. Consecutive bullet lines — even when split
 * by blank lines — group into one list, so a hand-written "→ … → … → …" block
 * renders as a single list instead of a wall of text.
 */
export function richText(s?: string | null): RichBlock[] {
  if (!s) return [];
  const blocks: RichBlock[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ type: "ul", items: list });
    list = [];
  };
  for (const raw of s.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flushPara(); // keep the list open across blank lines
      continue;
    }
    if (BULLET.test(line)) {
      flushPara();
      list.push(line.replace(BULLET, "").trim());
      continue;
    }
    flushList(); // a normal line ends any list
    para.push(line);
  }
  flushPara();
  flushList();
  return blocks;
}

/** A piece of inline text: plain, or a link when `href` is set. */
export interface InlineSegment {
  text: string;
  href?: string;
}

// Inline Markdown link: [text](url). URL has no whitespace; one level of
// balanced parentheses is allowed (e.g. Wikipedia URLs).
const MD_LINK = /\[([^\[\]]+)\]\((\S+?(?:\([^\s()]*\)\S*?)*)\)/g;

function safeHttpUrl(raw: string): string | undefined {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:"
      ? u.href
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Split a line of text into plain and link segments. Only inline Markdown
 * links with http(s) URLs become links; anything else (other schemes, empty
 * text, malformed syntax) stays as literal text. Segments are plain strings,
 * so the caller's template escapes them: no HTML is ever produced here.
 */
export function inlineLinks(s: string): InlineSegment[] {
  const out: InlineSegment[] = [];
  let last = 0;
  for (const m of s.matchAll(MD_LINK)) {
    const href = safeHttpUrl(m[2]);
    if (!href || !m[1].trim()) continue;
    const start = m.index ?? 0;
    if (start > last) out.push({ text: s.slice(last, start) });
    out.push({ text: m[1], href });
    last = start + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

export interface CvData {
  name: string;
  headline?: string;
  about?: string;
  avatar?: string;
  location?: string;
  openTo: string[];
  workplace?: string;
  experience: CvExperience[];
  education: CvEducation[];
  projects: CvProject[];
  certifications: CvCertification[];
  volunteering: CvVolunteering[];
  awards: CvAward[];
  languages: CvLanguage[];
  skills: string[];
  live: boolean;
  source: CvSource;
}

// id.sifa.defs# tokens → readable labels.
const OPEN_TO_LABELS: Record<string, string> = {
  collaborations: "Collaborations",
  boardPositions: "Board & advisory roles",
  mentoringOthers: "Mentoring",
  fullTimeRoles: "Full-time roles",
  partTimeRoles: "Part-time roles",
  contractRoles: "Contract work",
  consulting: "Consulting",
  speaking: "Speaking",
  advisoryRoles: "Advisory roles",
};
const WORKPLACE_LABELS: Record<string, string> = {
  remoteGlobal: "Remote, anywhere",
  remoteRegion: "Remote (same region)",
  remoteLocal: "Remote (same country)",
  remote: "Remote",
  hybrid: "Hybrid",
  onSite: "On-site",
};
// Language proficiency tokens → readable labels.
const PROFICIENCY_LABELS: Record<string, string> = {
  native: "Native",
  nativeOrBilingual: "Native / bilingual",
  native_or_bilingual: "Native / bilingual",
  fullProfessional: "Full professional",
  full_professional: "Full professional",
  professionalWorking: "Professional working",
  professional_working: "Professional working",
  limitedWorking: "Limited working",
  limited_working: "Limited working",
  elementary: "Elementary",
};
const proficiencyLabel = (v?: string): string | undefined => {
  const decoded = decodeEntities(v);
  if (!decoded) return undefined;
  return PROFICIENCY_LABELS[defKey(decoded)] ?? decoded;
};

const defKey = (v: string) => v.split("#").pop() ?? v;
const openToLabels = (arr?: string[]): string[] =>
  Array.isArray(arr)
    ? arr
        .map((v) => OPEN_TO_LABELS[defKey(String(v))])
        .filter((x): x is string => Boolean(x))
    : [];
// Pick the most permissive workplace preference for a single clean label.
const workplaceLabel = (arr?: string[]): string | undefined => {
  if (!Array.isArray(arr)) return undefined;
  const keys = arr.map((v) => defKey(String(v)));
  for (const k of [
    "remoteGlobal",
    "hybrid",
    "onSite",
    "remote",
    "remoteRegion",
    "remoteLocal",
  ]) {
    if (keys.includes(k)) return WORKPLACE_LABELS[k];
  }
  return undefined;
};

/** Format "2026-03" / "2000" → "Mar 2026" / "2000". */
function fmtDate(s?: string): string {
  if (!s) return "";
  const [y, m] = s.split("-");
  if (m) {
    const d = new Date(Number(y), Number(m) - 1, 1);
    return Number.isNaN(d.getTime()) ? y : format(d, "MMM yyyy");
  }
  return y;
}
const period = (start?: string, end?: string) =>
  [fmtDate(start), end ? fmtDate(end) : "Present"].filter(Boolean).join(" – ");

// The SDK types locations as LocationValue; older records stored a plain string.
const locOf = (loc?: LocationValue | string | null): string | undefined => {
  if (!loc) return undefined;
  if (typeof loc === "string") return loc;
  return (
    [loc.locality, loc.region, loc.country].filter(Boolean).join(", ") ||
    undefined
  );
};

/** Decode HTML entities (Sifa text can contain e.g. `&#x20;`, `&amp;`). Done in
 *  ONE pass so a decoded `&` is never re-scanned and double-decoded: input like
 *  `&amp;lt;` must stay `&lt;`, not collapse to `<` (CWE-116 double-unescaping). */
function decodeEntities(s?: string | null): string | undefined {
  if (!s) return undefined;
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
      const ent = (e as string).toLowerCase();
      if (ent[0] === "#") {
        const code =
          ent[1] === "x"
            ? parseInt(ent.slice(2), 16)
            : parseInt(ent.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return named[ent] ?? m;
    })
    .trim();
}

const FALLBACK: CvData = {
  name: "Guido X Jansen",
  headline: "Community builder · Cognitive psychologist · Experimentation",
  about:
    "Community builder and cognitive psychologist. For 20+ years I've helped grow developer & customer communities — and the teams that run them — using psychology and experimentation to turn participation into product strategy.",
  location: "Netherlands",
  openTo: ["Collaborations", "Board & advisory roles", "Mentoring"],
  workplace: "Remote, anywhere",
  experience: [
    {
      title: "Community & Developer Relations leadership",
      company: "Spryker",
      period: "2021 – 2024",
      description:
        "Built the community & DevRel function from zero; swapped 'one idea a month' for hackathons — 80+ community-built projects.",
    },
    {
      title: "Founder & host",
      company: "CRO.CAFE",
      period: "2018 – Present",
      description:
        "200+ conversations on growth, experimentation & optimization, in EN & NL.",
    },
  ],
  education: [
    {
      institution: "Applied Cognitive Psychology (Human Factors)",
      period: "2005 – 2007",
    },
    { institution: "Psychology, BSc", period: "2002 – 2005" },
  ],
  projects: [
    {
      name: "CRO.CAFE",
      description:
        "Podcast network on growth, experimentation & optimization, in EN & NL.",
      url: "https://www.cro.cafe/",
      period: "2018 – Present",
    },
    {
      name: "Sifa",
      description:
        "My portable professional profile on AT Protocol, and the source of this CV.",
      url: "https://sifa.id/p/gui.do",
      period: "2025 – Present",
    },
  ],
  certifications: [
    {
      name: "Online Test & Optimization Specialist",
      issuingOrg: "Online Dialogue",
      date: "2014",
    },
  ],
  volunteering: [
    {
      organization: "CmasterZ",
      role: "Mentor",
      cause: "Education",
      period: "2019 – Present",
    },
  ],
  awards: [
    {
      title: "Experimentation Culture Award",
      issuer: "Community vote",
      date: "2021",
      links: [],
    },
  ],
  languages: [
    { language: "Dutch", proficiency: "Native" },
    { language: "English", proficiency: "Full professional" },
  ],
  skills: [
    "Community strategy",
    "Developer relations",
    "Cognitive psychology",
    "Experimentation / CRO",
    "AI automation",
    "Open standards (AT Protocol)",
  ],
  live: false,
  source: "fallback",
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Map a Sifa profile response to the CV shape. */
function toCv(p: SifaProfile, source: CvSource): CvData {
  const experience: CvExperience[] = (p.positions ?? [])
    .filter((x) => !x.hidden)
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
    .map((x) => ({
      title: decodeEntities(x.title) ?? x.title,
      company: decodeEntities(x.company) ?? x.company,
      description: decodeEntities(x.description),
      period: period(x.startedAt, x.endedAt),
      location: locOf(x.location),
    }));

  const education: CvEducation[] = (p.education ?? [])
    .filter((x) => !x.hidden)
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
    .map((x) => ({
      institution: x.institution,
      detail:
        [x.degree, x.fieldOfStudy].filter(Boolean).join(" · ") || undefined,
      period: period(x.startedAt, x.endedAt),
    }));

  // Dedupe skills by name; activity-backed / most-endorsed first.
  const seen = new Set<string>();
  const skills: string[] = (p.skills ?? [])
    .slice()
    .sort(
      (a, b) =>
        Number(!!b.activityBacked) - Number(!!a.activityBacked) ||
        (b.endorsementCount ?? 0) - (a.endorsementCount ?? 0),
    )
    .map((s) => s.name)
    .filter((n: string) => {
      const key = n?.toLowerCase().trim();
      if (!n || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 24);

  const projects: CvProject[] = (p.projects ?? [])
    .filter((x) => !x.hidden)
    .sort((a, b) =>
      String(b.startDate ?? "").localeCompare(String(a.startDate ?? "")),
    )
    .map((x) => ({
      name: decodeEntities(x.name) ?? x.name,
      description: decodeEntities(x.description),
      url: x.url || undefined,
      period: period(x.startDate, x.endDate),
    }));

  const certifications: CvCertification[] = (p.certifications ?? [])
    .filter((x) => !x.hidden)
    .sort((a, b) =>
      String(b.issueDate ?? "").localeCompare(String(a.issueDate ?? "")),
    )
    .map((x) => ({
      name: decodeEntities(x.name) ?? x.name,
      // `authority` is the canonical field; `issuingOrg` is its deprecated alias.
      issuingOrg: decodeEntities(x.authority ?? x.issuingOrg),
      date: fmtDate(x.issueDate),
      credentialUrl: x.credentialUrl || undefined,
    }));

  const volunteering: CvVolunteering[] = (p.volunteering ?? [])
    .filter((x) => !x.hidden)
    .sort((a, b) =>
      String(b.startDate ?? "").localeCompare(String(a.startDate ?? "")),
    )
    .map((x) => ({
      organization: decodeEntities(x.organization) ?? x.organization,
      role: decodeEntities(x.role),
      cause: decodeEntities(x.cause),
      description: decodeEntities(x.description),
      period: period(x.startDate, x.endDate),
    }));

  const awards: CvAward[] = (p.honors ?? [])
    .filter((x) => !x.hidden)
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")))
    .map((x) => ({
      title: decodeEntities(x.title) ?? x.title,
      issuer: decodeEntities(x.issuer),
      description: decodeEntities(x.description),
      date: fmtDate(x.date),
      kindLabel:
        x.kind === "id.sifa.defs#honorNomination"
          ? getHonorKindLabel(x.kind)
          : undefined,
      links: (x.links ?? [])
        .filter((l) => /^https?:\/\//.test(l.url))
        .map((l) => ({ url: l.url, label: l.label || hostOf(l.url) })),
    }));

  const languages: CvLanguage[] = (p.languages ?? [])
    .filter((x) => !x.hidden)
    .map((x) => ({
      language: decodeEntities(x.language) ?? x.language,
      proficiency: proficiencyLabel(x.proficiency),
    }));

  // Scalar fields keep a fallback; an empty list section stays empty (the
  // page hides it) rather than showing made-up entries.
  return {
    name: decodeEntities(p.displayName) ?? p.handle ?? FALLBACK.name,
    headline: decodeEntities(p.headline),
    about: decodeEntities(p.about),
    avatar: p.avatar ?? undefined,
    location: locOf(p.location) ?? p.locationCountry ?? FALLBACK.location,
    openTo: openToLabels(p.openTo).length
      ? openToLabels(p.openTo)
      : FALLBACK.openTo,
    workplace: workplaceLabel(p.preferredWorkplace) ?? FALLBACK.workplace,
    experience,
    education,
    projects,
    certifications,
    volunteering,
    awards,
    languages,
    skills,
    live: source === "live",
    source,
  };
}

const PROFILE_HANDLE = "gui.do";
const SIFA_BASE = "https://sifa.id";
/** Name used in build warnings and the pds-cache deploy notice. */
const CACHE_LABEL = `Sifa profile ${PROFILE_HANDLE} (/cv)`;
const WARN_SOURCE = { name: "SIFA APPVIEW" };

interface ProfileCacheFile {
  handle: string;
  fetchedAt: string;
  profile: SifaProfile;
}

/** Sections that make up the CV body, counted for the shrink guard. */
const sectionCount = (p: SifaProfile): number =>
  (p.positions?.length ?? 0) +
  (p.education?.length ?? 0) +
  (p.projects?.length ?? 0) +
  (p.certifications?.length ?? 0) +
  (p.volunteering?.length ?? 0) +
  (p.honors?.length ?? 0) +
  (p.languages?.length ?? 0);

export interface GetCvOptions {
  fetchImpl?: typeof fetch;
  /** Defaults to the PDS loader's `.pds-cache/`, kept between builds. */
  cacheDir?: string;
  timeoutMs?: number;
}

/**
 * The CV from Guido's Sifa profile, built once per deploy (/cv is static).
 *
 * Fails the way the PDS loader does (src/lib/pds/loader.ts): every good live
 * response is cached in `.pds-cache/`; when sifa.id is down, slow, or returns a
 * profile that lost most of its entries, the last good copy is used instead,
 * with a loud build warning and a recorded fallback that the pds-cache Netlify
 * plugin turns into a deploy notice. Only with no cached copy at all does it
 * fall back to the small built-in FALLBACK (same warning). Never throws.
 */
export async function getCV(opts: GetCvOptions = {}): Promise<CvData> {
  const cacheDir = opts.cacheDir ?? defaultCacheDir();
  const file = path.join(cacheDir, `sifa-profile--${PROFILE_HANDLE}.json`);
  const cached = await readCache<ProfileCacheFile>(file);

  let reason: string;
  try {
    const p = await fetchProfile(
      { baseUrl: SIFA_BASE, fetch: opts.fetchImpl },
      PROFILE_HANDLE,
      { timeoutMs: opts.timeoutMs ?? 15_000 },
    );
    if (!p) {
      reason = `no profile for ${PROFILE_HANDLE} on ${SIFA_BASE}`;
    } else {
      const before = cached?.profile ? sectionCount(cached.profile) : 0;
      const after = sectionCount(p);
      if (!allowShrinkFromEnv() && isSuspiciousShrink(before, after)) {
        reason =
          `live profile has ${after} CV entries, the cached copy has ${before}; ` +
          `kept the cached copy (ALLOW_SHRINK=1 accepts the drop)`;
      } else {
        const cv = toCv(p, "live");
        try {
          await writeCache(file, {
            handle: PROFILE_HANDLE,
            fetchedAt: new Date().toISOString(),
            profile: p,
          } satisfies ProfileCacheFile);
        } catch (err) {
          console.warn(
            `[cv] could not cache the Sifa profile in ${cacheDir}: ${err instanceof Error ? err.message : err}`,
          );
        }
        return cv;
      }
    }
  } catch (err) {
    reason = err instanceof Error ? err.message : String(err);
  }

  if (cached?.profile) {
    try {
      const cv = toCv(cached.profile, "cache");
      warnLoudly(CACHE_LABEL, cached.fetchedAt, reason, "outage", WARN_SOURCE);
      await noteFallback(cacheDir, cached.fetchedAt, reason);
      return cv;
    } catch (err) {
      reason += `; cached copy unusable: ${err instanceof Error ? err.message : err}`;
    }
  }

  warnLoudly(CACHE_LABEL, "", reason, "outage", {
    ...WARN_SOURCE,
    detail: "The page shows the small built-in FALLBACK CV.",
  });
  await noteFallback(cacheDir, "never (built-in fallback)", reason);
  return FALLBACK;
}

/** recordFallback, but a failed write never breaks the /cv build. */
async function noteFallback(
  cacheDir: string,
  fetchedAt: string,
  reason: string,
): Promise<void> {
  try {
    await recordFallback(cacheDir, {
      collection: CACHE_LABEL,
      fetchedAt,
      reason,
    });
  } catch {
    // The banner above is already in the build log.
  }
}
