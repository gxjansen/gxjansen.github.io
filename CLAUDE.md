# gui.do (gxjansen.github.io)

Guido X Jansen's personal site. Astro 7, Tailwind v4 (Vite plugin), MDX, React islands, Netlify. Static output plus a few on-demand routes (`prerender = false`: `/bookshelf`, `/ama/q/[id]`, `/api/*`). `/now` is static with a server island (`server:defer`) for its live half. Default branch is `master`.

## Workflow

- Work in a worktree off `origin/master`. Never edit the main checkout.
- Node 24 (`.nvmrc`). Install with `npm ci`.
- Squash-merge PRs after the required checks pass: Build, Test, Format, Type Check, axe.
- Commit messages and PR text are plain and neutral. No AI attribution, no Co-Authored-By.
- `.gitignore` ignores `AGENTS.md`; this file (`CLAUDE.md`) is the committed agent guidance.

## Commands

- `npx astro check` (type check, must be 0 errors)
- `npx vitest run` (unit tests; `npm test` is watch mode)
- `npm run format:check` / `npm run format` (Prettier over `src/`; the pre-commit hook formats staged files)
- Build: `flock /tmp/guido-astro-build.lock npx astro build` (the lock stops parallel sessions building at once). `npm run build` also runs the Standard.site publish and robots test.
- `npm run test:a11y` runs Playwright axe against the built site.
- `npm run test:urls` hits external sites; opt-in only.

## Where things live

- Posts: `src/content/post/<slug>/index.mdx`. Other collections: `src/content/{authors,presentations}`.
- Structured site data: `src/data/` (`events.snapshot.json`, `events-overrides.json`, `homeContent.ts`, `press-coverage.ts`, `socialLinks.ts`, `training.ts`, ...).
- Pages: `src/pages/`. Files prefixed `_` (such as `now/_markdown.ts`) are not routed.
- Styles: `src/styles/` (`tailwind.css` has the `@theme` tokens). Design notes: `DESIGN.md`.
- Dev-only routes (`/internal/ama/*`, the AMA card gallery and renderers, and the `/internal/styleguide` UI style guide): `src/dev-routes/`, injected by `src/integrations/dev-routes.ts` only outside Netlify (local dev, local builds, CI). Every Netlify build (production, deploy previews, branch deploys) 404s them.
- Netlify Functions: `netlify/functions/` (newsletter via Listmonk, ALTCHA challenge).
- Redirects and headers: `netlify.toml`, `public/_redirects`.
- PDS-driven slash pages (`/verify`): `src/lib/pds/loader.ts` loads one collection at build time and validates it with zod. A schema mismatch fails the build; a PDS outage falls back to `.pds-cache/` (kept between builds by `netlify/plugins/pds-cache` and `actions/cache` in CI) with a deploy warning.

## Known traps

- No `@apply` in `.scss`: the Tailwind Vite plugin skips `.scss`. Use plain CSS or utility classes.
- `compressHTML: true` in `astro.config.mjs` is intentional. Astro 7's default (`'jsx'`) strips whitespace between inline elements.
- Netlify Functions are v2: `export default async (req: Request): Promise<Response>` plus `export const config`. No custom `path`; they stay under `/.netlify/functions/<name>`.
- `src/data/__tests__/validateUrls.test.ts` needs the network and only runs with `RUN_URL_TESTS=1`.
- Testimonials on `/` and `/about/` are randomized per build, so those pages differ between builds.
- `scripts/standard-site-publish.mjs` runs inside `npm run build` but only publishes on Netlify production builds (`CONTEXT=production`) or local manual runs. Previews and branch deploys skip it before reading credentials.
- `src/icons/` holds only the icons the site uses. astro-icon loads and optimizes every file in it on each build, which is why the full Tabler set was removed. To add an icon, copy its SVG from https://tabler.io/icons into `src/icons/tabler/...` (or use one from the `tabler` iconify set listed in `astro.config.mjs`). A missing icon name fails the build.
- Netlify redirect `conditions` only match Language, Country, Role and Cookie, never headers. `Accept: text/markdown` negotiation is the edge function `netlify/edge-functions/markdown-negotiation.ts`, which serves the page's built `index.md`.
- `grid-template-areas` strings with a `.` null cell next to a name (`"rail main ."`) lose the space in the minified CSS (`"rail main."`), which browsers reject. Use numeric `grid-area` lines or avoid `.` cells.
- `src/data/events.snapshot.json` is generated. Edit `events-overrides.json` for manual corrections, not the snapshot.

## Events snapshot

`.github/workflows/events-snapshot.yml` runs daily (05:17 UTC), runs `npm run events:snapshot` to refresh the snapshot from Guido's AT Protocol records, and opens a data-only PR that auto-merges after checks. The same run refreshes `src/data/pds-fingerprints.json` (`scripts/pds-fingerprints.mjs`, hashes of the collections /verify and /domains load at build time), so a changed record there also produces that PR and a deploy. A new PDS-driven page adds its collection as a key in that file. It also refreshes `src/data/grain-latest.json` (`scripts/snapshot-grain.mjs`, the newest Grain galleries by date; the archive is imported and backdated, so a render can't find them without a full scan). It needs the `EVENTS_SNAPSHOT_TOKEN` secret.

The /now Code card and homepage code rows come from GitHub (public events of `gxjansen`, Singi Labs included) and Tangled (repos declared by gui.do and singi.dev, read from tangled.org Atom feeds) in `src/lib/codeActivity.ts`, not from Sifa, which never sees pushes. An optional `GITHUB_TOKEN` env var lifts GitHub's 60 requests/hour unauthenticated limit.

The same workflow's `bluesky-links` job runs `scripts/bluesky-autolink.mjs`: it finds Guido's earliest own Bluesky post linking to each post from the last 120 days without `blueskyUri`, writes the at:// URI into the frontmatter and opens an auto-merging PR. Juttu comments need the matching `bskyPostRef` on the `site.standard.document` record, which `standard-site-publish.mjs` writes on the next production build.

## CI

- `ci.yml`: build, test, format, typecheck. `a11y.yml`: axe. `lighthouse.yml`: Lighthouse CI. `codeql.yml`: CodeQL.
- `links.yml`: lychee on `dist/`, weekly. Never blocks. Opens or updates one issue when links break. False positives go in `.lycheeignore` with a comment.
- `pages-redirect.yml`: manual. Replaces the GitHub Pages copy (dev.gui.do, gxjansen.github.io) with a redirect to gui.do.
