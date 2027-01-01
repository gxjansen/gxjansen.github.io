/**
 * Per-URL <lastmod> values for the sitemap (astro.config.mjs).
 *
 * A lastmod is only useful when it changes with the page, so only pages with
 * a real date get one: posts (updatedDate, else pubDate) and past events
 * (the event date). Every other URL goes without; a build timestamp on all of
 * them would change on every deploy and tell crawlers nothing.
 *
 * astro.config.mjs can't use astro:content, so the post dates are read from
 * the frontmatter directly. The post schema (src/content.config.ts) keeps
 * both fields as plain YAML dates or date strings.
 */
import * as fs from "node:fs";
import * as path from "node:path";

/** A top-level scalar from a YAML frontmatter block, quotes stripped. */
export function frontmatterField(
  source: string,
  field: string,
): string | undefined {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1];
  if (!block) return undefined;
  const line = new RegExp(`^${field}:[ \\t]*(.+?)[ \\t]*$`, "m").exec(block);
  if (!line) return undefined;
  return line[1].replace(/^(["'])(.*)\1$/, "$2").trim() || undefined;
}

/** ISO timestamp for a frontmatter date, or undefined when unparseable. */
function toIso(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * "/post/<slug>/" -> lastmod for every post under `dir`. The slug matches the
 * collection id (src/content.config.ts stripIndexId): `<slug>/index.mdx` or
 * `<slug>.mdx`.
 */
export function postLastmods(
  dir: string = path.resolve("src/content/post"),
): Map<string, string> {
  const result = new Map<string, string>();
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    let file: string | undefined;
    let slug: string;
    if (entry.isDirectory()) {
      slug = entry.name;
      file = ["index.mdx", "index.md"]
        .map((name) => path.join(dir, entry.name, name))
        .find((candidate) => fs.existsSync(candidate));
    } else {
      const match = /^(.+)\.mdx?$/.exec(entry.name);
      if (!match) continue;
      slug = match[1];
      file = path.join(dir, entry.name);
    }
    if (!file) continue;
    const source = fs.readFileSync(file, "utf-8");
    const lastmod =
      toIso(frontmatterField(source, "updatedDate")) ??
      toIso(frontmatterField(source, "pubDate"));
    if (lastmod) result.set(`/post/${slug}/`, lastmod);
  }
  return result;
}

/**
 * "/events/<id>/" -> the event date, for events that have taken place. A
 * future date isn't a valid lastmod, so upcoming events get none.
 */
export function eventLastmods(
  events: { id: string; date: string }[],
  now: Date = new Date(),
): Map<string, string> {
  const result = new Map<string, string>();
  for (const event of events) {
    const iso = toIso(event.date);
    if (iso && new Date(iso) <= now) result.set(`/events/${event.id}/`, iso);
  }
  return result;
}
