/**
 * "On this page" items for an article, from the headings Astro's `render()`
 * returns. Keeps h2 and h3; the shallowest level present becomes the top
 * level, deeper ones are marked `sub` (indented in the rail, hidden in the
 * small-screen strip). Returns nothing for articles with fewer than two
 * entries: a one-item index is noise.
 */
import type { MarkdownHeading } from "astro";

export interface TocItem {
  id: string;
  name: string;
  sub?: boolean;
}

const MIN_ITEMS = 2;

export function tocItems(headings: MarkdownHeading[]): TocItem[] {
  const kept = headings.filter(
    (h) => h.depth >= 2 && h.depth <= 3 && h.slug && h.text.trim(),
  );
  if (kept.length < MIN_ITEMS) return [];
  const top = Math.min(...kept.map((h) => h.depth));
  return kept.map((h) => ({
    id: h.slug,
    name: h.text.trim(),
    ...(h.depth > top ? { sub: true } : {}),
  }));
}
