/**
 * Site-only fields for the /uses items, keyed by the item's full AT-URI
 * (names are not unique: there are two "Tangled" items). The items themselves
 * are records on Guido's PDS, edited with pdsls.dev; only what a record cannot
 * hold lives here: `traits`, `icon` and `photo`. An item without an entry
 * renders with none of them. An entry whose AT-URI is no longer in
 * uses.snapshot.json fails usesDerive.test.ts: remove it.
 *
 * Rules for the records (edited on the PDS) and for this file:
 * - Dates are "YYYY" or "YYYY-MM" strings. No days.
 * - `replaces` lives on the new item only. A dropped item's "replaced by" is
 *   derived from the items whose `replaces` names it (case-insensitive).
 * - `url` is a public homepage or repository. Never a self-hosted instance,
 *   hostname or IP. No versions, network layout or home-security details.
 *
 * The usesDefaults tests act as gates on PDS edits: a role in the profile's
 * `defaults` that ends up with no current item (an item dropped or deleted)
 * fails CI on the snapshot PR. Fix the record or the profile in pdsls.
 *
 * - `defaultName`: the name shown on the Defaults list when the item is a
 *   bundle and the default is one part of it ("Ghostty").
 * - `traits`: filter tags (eu, openSource, selfHosted), in display order.
 * - `photo`: file name in src/assets/images/uses/. Own photos, with metadata
 *   stripped and nothing personal in frame. A vendor image only where Guido
 *   chose one (interstuhl-twentyfour.jpg).
 * - `icon`: iconify name ("simple-icons:astro", "tabler:rss") shown next to
 *   the name when there is no photo. Add new names to the astro-icon include
 *   list in astro.config.mjs.
 */
import type { UsesOverride } from "./usesDerive";

export const overrides: Record<string, UsesOverride> = {
  // Desktop PC (AMD Ryzen, RTX 5070)
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3j2f": {
    icon: "tabler:device-desktop",
  },
  // ThinkPad X1 Carbon
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3k2f": {
    photo: "thinkpad-x1-carbon.jpg",
  },
  // Fairphone 6
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3l2f": {
    traits: ["eu"],
    photo: "fairphone-6.jpg",
  },
  // ZSA Voyager
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3m2f": {
    photo: "zsa-voyager.jpg",
  },
  // Supernote Manta
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3n2f": {
    traits: ["selfHosted"],
    photo: "supernote-manta.jpg",
  },
  // Fully Jarvis L-shaped standing desk
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3o2f": {
    icon: "tabler:desk",
  },
  // Aeris Muvmat
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3p2f": {
    traits: ["eu"],
    icon: "tabler:shoe",
  },
  // Interstuhl TWENTYFOUR
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3q2f": {
    traits: ["eu"],
    photo: "interstuhl-twentyfour.jpg",
  },
  // Sony WH-1000XM5
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3r2f": {
    icon: "tabler:headphones",
  },
  // Samsung Galaxy Buds Pro
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3s2f": {
    icon: "tabler:headphones",
  },
  // Garmin Epix Pro
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3t2f": {
    icon: "simple-icons:garmin",
  },
  // Firewalla
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3u2f": {
    icon: "simple-icons:firewalla",
  },
  // Home Assistant Green with a Zigbee and Thread (Matter) stick
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3v2f": {
    traits: ["openSource", "selfHosted"],
    photo: "home-assistant-green.jpg",
  },
  // HomeWizard P1 meter, water meter and plugs
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3w2f": {
    traits: ["eu"],
    icon: "tabler:plug",
  },
  // Raspberry Pi 5
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3x2f": {
    traits: ["selfHosted"],
    photo: "raspberry-pi-5.jpg",
  },
  // Stages SB20
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3y2f": {
    icon: "tabler:bike",
  },
  // DYMO LabelManager 160
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt3z2f": {
    photo: "dymo-labelmanager-160.jpg",
  },
  // Brother color laser printer
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyt422f": {
    icon: "tabler:printer",
  },
  // Canon SELPHY photo printer
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3c2f": {
    icon: "tabler:printer",
  },
  // CachyOS with KDE Plasma
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3d2f": {
    traits: ["openSource"],
    icon: "simple-icons:cachyos",
    defaultName: "CachyOS",
  },
  // chezmoi with metapac
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3e2f": {
    traits: ["openSource"],
    icon: "tabler:file-settings",
  },
  // Zen browser
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3f2f": {
    traits: ["openSource"],
    icon: "simple-icons:zenbrowser",
  },
  // Handy
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3g2f": {
    traits: ["openSource"],
    icon: "tabler:microphone",
  },
  // LibreOffice
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3h2f": {
    traits: ["eu", "openSource"],
    icon: "simple-icons:libreoffice",
  },
  // Ghostty and tmux, with sesh and workmux
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3i2f": {
    traits: ["openSource"],
    icon: "simple-icons:ghostty",
    defaultName: "Ghostty",
  },
  // Zed
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3j2f": {
    traits: ["openSource"],
    icon: "simple-icons:zedindustries",
  },
  // Astro
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3k2f": {
    traits: ["openSource"],
    icon: "simple-icons:astro",
  },
  // GitHub + GitHub Actions on my own runner
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3l2f": {
    traits: ["selfHosted"],
    icon: "simple-icons:githubactions",
  },
  // Codeberg
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3m2f": {
    traits: ["eu", "openSource"],
    icon: "simple-icons:codeberg",
  },
  // Termux
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3n2f": {
    traits: ["openSource"],
    icon: "tabler:terminal-2",
  },
  // Tangled
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3o2f": {
    traits: ["openSource"],
    icon: "simple-icons:tangled",
  },
  // Ollama
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3p2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:ollama",
  },
  // OpenRouter
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3q2f": {
    icon: "simple-icons:openrouter",
  },
  // OpenCode
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3r2f": {
    traits: ["openSource"],
    icon: "simple-icons:opencode",
  },
  // Mistral Vibe
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3s2f": {
    traits: ["eu"],
    icon: "simple-icons:mistralai",
  },
  // Obsidian
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3t2f": {
    icon: "simple-icons:obsidian",
  },
  // FreshRSS
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3u2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:freshrss",
  },
  // Synology NAS
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3v2f": {
    traits: ["selfHosted"],
    icon: "simple-icons:synology",
  },
  // Home lab tools
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3w2f": {
    traits: ["openSource", "selfHosted"],
    icon: "tabler:box-multiple",
  },
  // Immich
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyu3x2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:immich",
  },
  // Plex
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv372f": {
    traits: ["selfHosted"],
    icon: "simple-icons:plex",
  },
  // NVIDIA Shield TV Pro
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3a2f": {
    icon: "simple-icons:nvidia",
  },
  // Audiobookshelf
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3b2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:audiobookshelf",
  },
  // RedReader
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3c2f": {
    traits: ["openSource"],
    icon: "simple-icons:reddit",
  },
  // Symfonium
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3d2f": {
    icon: "tabler:headphones",
  },
  // Plexamp
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3e2f": {
    icon: "tabler:headphones",
  },
  // Grayjay
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3f2f": {
    icon: "tabler:player-play",
  },
  // NPO Start
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3g2f": {
    traits: ["eu"],
    icon: "tabler:device-tv",
  },
  // Hetzner
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3h2f": {
    traits: ["eu"],
    icon: "simple-icons:hetzner",
  },
  // cal.rs booking page
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3i2f": {
    traits: ["selfHosted"],
    icon: "tabler:calendar",
  },
  // Self-hosted podcast feeds
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3j2f": {
    traits: ["selfHosted"],
    icon: "tabler:rss",
  },
  // Umami
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3k2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:umami",
  },
  // Listmonk
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3l2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:listmonk",
  },
  // Grafana
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3m2f": {
    traits: ["openSource", "selfHosted"],
    icon: "simple-icons:grafana",
  },
  // Kairos (my own scheduler)
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3n2f": {
    traits: ["selfHosted"],
    icon: "tabler:calendar-time",
  },
  // Netlify
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3o2f": {
    icon: "simple-icons:netlify",
  },
  // darktable and RawTherapee
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3p2f": {
    traits: ["openSource"],
    icon: "tabler:aperture",
    defaultName: "darktable",
  },
  // OBS Studio
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3q2f": {
    traits: ["openSource"],
    icon: "simple-icons:obsstudio",
  },
  // Canon R6 Mark II with 24-105, 70-200, 50 and 35mm lenses
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3r2f": {
    icon: "tabler:camera",
  },
  // Sony RX100 V
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3s2f": {
    icon: "simple-icons:sony",
  },
  // Røde Procaster and Wireless Pro with Elgato Wave XLR
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3t2f": {
    icon: "tabler:microphone",
  },
  // Elgato Key Light, Key Light Air and Prompter
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3u2f": {
    icon: "tabler:bulb",
  },
  // Elgato Stream Deck and Stream Deck XL
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3v2f": {
    icon: "simple-icons:elgato",
  },
  // Steam
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyv3w2f": {
    icon: "simple-icons:steam",
  },
  // Raspberry Pi 4 with Batocera
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw362f": {
    traits: ["openSource"],
    icon: "tabler:device-gamepad-2",
  },
  // Minecraft Bedrock server
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw372f": {
    traits: ["selfHosted"],
    icon: "simple-icons:minecraft",
  },
  // Bluesky
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3a2f": {
    traits: ["openSource"],
    icon: "simple-icons:bluesky",
  },
  // Sifa ID
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3b2f": {
    traits: ["eu"],
    icon: "tabler:id-badge-2",
  },
  // Signal
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3c2f": {
    traits: ["openSource"],
    icon: "simple-icons:signal",
  },
  // WhatsApp
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3d2f": {
    icon: "simple-icons:whatsapp",
  },
  // Telegram
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3e2f": {
    icon: "simple-icons:telegram",
  },
  // Marque
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3f2f": {
    icon: "tabler:world-www",
  },
  // Fastmail
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3g2f": {
    icon: "tabler:mail",
  },
  // Bitwarden
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3h2f": {
    traits: ["openSource"],
    icon: "simple-icons:bitwarden",
  },
  // Aegis Authenticator
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3i2f": {
    traits: ["eu", "openSource"],
    icon: "tabler:shield-lock",
  },
  // YubiKey
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3j2f": {
    traits: ["eu"],
    icon: "simple-icons:yubico",
  },
  // Jellyfin
  "at://did:plc:45uheisi25szrjvjurfpritx/is.using.item/3n4k5lhyw3n2f": {
    traits: ["openSource", "selfHosted"],
  },
};
