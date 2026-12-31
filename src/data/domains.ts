/**
 * Hand-kept data for /domains: the domain list, groups, notes, links,
 * aliases and domains left off the page. src/lib/marque.ts merges it with
 * Guido's `at.marque.domain` records.
 *
 * Since December 2026 Marque keeps those records in a private space, so the
 * public read returns none and `extraDomains` below is the full list. If the
 * records become public again, a Marque record wins over its entry here.
 *
 * A domain without an override shows up under "Everything else"; add an
 * override here to give it a group and a note. An override for a domain that
 * has no record (and isn't in extraDomains) is ignored.
 */

export type DomainGroupId = "personal" | "atproto" | "projects" | "other";

export const domainGroups: {
  id: DomainGroupId;
  label: string;
  text?: string;
}[] = [
  {
    id: "personal",
    label: "Personal",
    text: "gxjansen and guidojansen in .com, .nl and .org: held as I used some of these in the past and to prevent squatting.",
  },
  { id: "atproto", label: "AT Protocol" },
  { id: "projects", label: "Other projects" },
  { id: "other", label: "Everything else" },
];

export interface DomainOverride {
  group?: DomainGroupId;
  note?: string;
  /** Link the domain when it serves a site. */
  url?: string;
  /** Shown on top, outside the groups. */
  pinned?: boolean;
  /** Left off the page (private use, or not mine). */
  hidden?: boolean;
  /**
   * Redirects to another listed domain: shown as small print under that
   * domain instead of as its own entry.
   */
  aliasOf?: string;
}

/**
 * Every domain on the page. `dnssec` from a DS lookup on 2026-12-31; recheck
 * when a domain moves registrar.
 */
export const extraDomains: { domain: string; dnssec?: boolean }[] = [
  { domain: "gui.do" },
  // Personal
  { domain: "guidojansen.com", dnssec: true },
  { domain: "guidojansen.nl", dnssec: true },
  { domain: "guidojansen.org", dnssec: true },
  { domain: "gxjansen.com", dnssec: true },
  { domain: "gxjansen.nl", dnssec: true },
  { domain: "gxjansen.org", dnssec: true },
  // AT Protocol
  { domain: "2048.social", dnssec: true },
  { domain: "atcommons.eu", dnssec: true },
  { domain: "atgora.forum" },
  { domain: "barazo.forum" },
  { domain: "kootana.social", dnssec: true },
  { domain: "kutana.social", dnssec: true },
  { domain: "sifa.id", dnssec: true },
  { domain: "sifa.page" },
  { domain: "sifa.work", dnssec: true },
  { domain: "singi.dev", dnssec: true },
  { domain: "uses.at", dnssec: true },
  { domain: "using.is" },
  // Other projects
  { domain: "a11y.nl" },
  { domain: "cro.cafe", dnssec: true },
  { domain: "dutchento.com", dnssec: true },
  { domain: "dutchento.org", dnssec: true },
  { domain: "magento.nl", dnssec: true },
  { domain: "spryker.nl", dnssec: true },
];

export const domainOverrides: Record<string, DomainOverride> = {
  "gui.do": {
    pinned: true,
    note: "This site and my main Atmosphere account.",
    url: "https://gui.do/",
  },

  "sifa.id": {
    group: "atproto",
    note: "Sifa ID, professional profiles on AT Protocol. Think LinkedIn, but open.",
    url: "https://sifa.id/",
  },
  "sifa.work": { aliasOf: "sifa.id" },
  "sifa.page": { aliasOf: "sifa.id" },
  "barazo.forum": {
    group: "atproto",
    note: "Barazo, federated forums on AT Protocol. Open source Discourse/Flarum alternative.",
    url: "https://barazo.forum/",
  },
  "atgora.forum": { aliasOf: "barazo.forum" },
  "singi.dev": {
    group: "atproto",
    note: "Singi Labs, where I'm building on the Atmosphere, the next generation of the internet.",
    url: "https://singi.dev/",
  },
  "kootana.social": {
    group: "atproto",
    note: "Kootana by Sifa, an app for meeting people at events.",
    url: "https://kootana.social/",
  },
  "kutana.social": { aliasOf: "kootana.social" },
  "uses.at": {
    group: "atproto",
    note: "See the tools, apps, and gear people use, and share your own stack.",
    url: "https://uses.at/",
  },
  "using.is": { aliasOf: "uses.at" },
  "2048.social": {
    group: "atproto",
    note: "The 2048 game, but the tiles are Bluesky avatars of your friends.",
    url: "https://2048.social/",
  },

  "a11y.nl": { group: "projects", note: "Some self-hosted services." },
  "cro.cafe": {
    group: "projects",
    note: "CRO.CAFE, my podcast and community on experimentation.",
    url: "https://www.cro.cafe/",
  },
  "dutchento.org": {
    group: "projects",
    note: "The Dutch Magento community I started. Now redirects here.",
  },
  "dutchento.com": { aliasOf: "dutchento.org" },
  "magento.nl": { group: "projects", url: "https://gui.do/communities/" },
  "spryker.nl": { group: "projects", url: "https://gui.do/communities/" },
  "atcommons.eu": {
    group: "atproto",
    note: "Home of the shared code and lexicons for the atproto.* community sites.",
    url: "https://atproto.eu/",
  },

  "gxjansen.com": { group: "personal" },
  "gxjansen.nl": { group: "personal" },
  "gxjansen.org": { group: "personal" },
  "guidojansen.com": { group: "personal" },
  "guidojansen.nl": { group: "personal" },
  "guidojansen.org": { group: "personal" },

  // Left off the page.
  // Managed for the local communities, not mine.
  "atproto.ch": { hidden: true },
  "atproto.pl": { hidden: true },
  // Private use.
  "svl2.nl": { hidden: true },
  "devroede.nl": { hidden: true },
};
