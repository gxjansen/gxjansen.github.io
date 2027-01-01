/**
 * Where the off-site short links in public/_redirects end up. Pages link to
 * these URLs directly, so a click skips the redirect hop and the link checker
 * (which can't follow _redirects on disk) sees a real URL. The short links
 * themselves stay for typing and sharing.
 *
 * src/data/__tests__/offsiteTargets.test.ts keeps these in sync with
 * public/_redirects.
 */
export const OFFSITE_TARGETS = {
  /** /photos: photos on Grain. */
  photos: "https://grain.social/profile/gui.do",
  /** /atmosphereconf: the conference site. */
  atmosphereconf: "https://atmosphereconf.org",
} as const;
