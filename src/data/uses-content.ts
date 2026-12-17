/**
 * Hand-written content of the /uses page: the principles, the group order,
 * the filter labels and the defaults that are not items. Everything about the
 * items themselves lives in Guido's is.using.* records (uses.snapshot.json).
 */
import type { UsesTrait } from "./uses";

export interface UsesPrinciple {
  title: string;
  text: string;
  /** Site-only, not a record field: the filter this principle links to. */
  trait?: UsesTrait;
}

/** Last content edit (YYYY-MM-DD). */
export const updated = "2026-11-06";
/** Last time the whole list was checked against reality (YYYY-MM-DD). */
export const lastReviewed = "2026-11-04";

export const principles: UsesPrinciple[] = [
  {
    title: "Own the data, or be able to leave",
    text: "Before I adopt a tool I assume I will one day want to leave it again, so I want to confirm the available exit strategy. An app that lets me export plain files (e.g. Markdown) and uses open protocols (e.g. CalDAV) will beat a nicer app that holds my data hostage.",
  },
  {
    title: "Open standards first, open source second",
    trait: "openSource",
    text: "I start with open protocols and formats that more than one tool speaks - AT Protocol, CalDAV, IMAP, Markdown - because that's what lets me actually leave. Open source is the bonus: I can read the code, adjust it if I need to. But I'll take a closed app on an open protocol over an open app that locks my data in. Closed is fine if my data stays mine and leaving costs nothing: Plex is closed, but my library is plain files on my NAS, so I could switch to Jellyfin tomorrow like nothing happened.",
  },
  {
    title: "Local-first, cloud optional",
    trait: "selfHosted",
    text: "Home automations, media players and family photos should keep working when the internet (or a vendor) doesn't. Cloud is a nice extra, but things shouldn't break when it's gone.",
  },
  {
    title: "The bankruptcy test",
    text: "For hardware I ask what happens if the company disappears: a device with a local API keeps working, while a cloud-only one (e.g. most voice assistants) becomes e-waste.",
  },
  {
    title: "Buy once, never rent your own data",
    text: "I pick a one-time purchase when one exists. The subscriptions I have are mostly for convenience or to support the makers, not for access to my own data.",
  },
  {
    title: "EU law-respecting, EU-hosted preferred",
    trait: "eu",
    text: "GDPR exists for a reason, so I lean towards European providers. I'm an EU citizen, so non-EU tools still have to respect my rights under GDPR, and when they do, using them is fine. Avoiding every piece of software or hardware that phones home is not practical, so I disable telemetry or block it.",
  },
  {
    title: "Own my identity",
    text: "My own email domain makes later migration easier: the provider behind it can change while my address stays the same. I use my own domain as my handle (gui.do) on Bluesky via AT Protocol and keep my account data on a PDS, the server that stores it, so I can swap out the PDS host whenever I want while my handle and followers stay where they are.",
  },
  {
    title: "Replace gradually",
    text: "My selection criteria evolve over time, but that doesn't mean that I throw out all my gear the moment it no longer fits: I try to make practical and environmentally conscious decisions and (re)use what I can. It's about making decisions that take me in the right direction and form good future foundations, not about having it all perfect right now.",
  },
];

/** Display order of the item groups on the page. */
export const categoryOrder = [
  "Personal hardware",
  "Home",
  "OS and desktop",
  "Development",
  "AI (local and hosted)",
  "Notes and reading",
  "Media",
  "Self-hosted and web",
  "Photo, video and streaming",
  "Studio and presenting",
  "Gaming",
  "Communication and privacy",
] as const;

/** Filter labels on the page, in display order. */
export const traitLabels: Record<UsesTrait, string> = {
  eu: "EU",
  openSource: "Open source",
  selfHosted: "I host it myself",
};

/** Defaults that are not items on /uses: shown as plain text. */
export const plainDefaults: { slot: string; name: string; after?: string }[] = [
  { slot: "Search", name: "DuckDuckGo", after: "Browser" },
];

/**
 * The site's display name for each known role key of the profile's `defaults`,
 * used when a role has no `label`.
 */
export const roleNames: Record<string, string> = {
  browser: "Browser",
  search: "Search",
  "mail-client": "Mail client",
  "mail-service": "Mail service",
  calendar: "Calendar",
  contacts: "Contacts",
  notes: "Notes",
  todo: "To-do",
  passwords: "Passwords",
  "2fa": "2FA",
  chat: "Chat",
  "video-calls": "Video calls",
  social: "Social",
  rss: "RSS",
  "read-later": "Read later",
  bookmarks: "Bookmarks",
  music: "Music",
  podcasts: "Podcasts",
  audiobooks: "Audiobooks",
  video: "Video",
  photos: "Photos",
  "photo-editing": "Photo editing",
  "cloud-storage": "Cloud storage",
  backup: "Backup",
  office: "Office",
  "code-editor": "Code editor",
  terminal: "Terminal",
  "code-hosting": "Code hosting",
  vpn: "VPN",
  maps: "Maps",
};
