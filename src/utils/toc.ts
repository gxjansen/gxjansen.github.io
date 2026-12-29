/**
 * "On this page" items for an article, from the headings Astro's `render()`
 * returns. Top-level sections (h2) only: with h3s included, long posts
 * turned into a wall of wrapped lines in the rail. Returns nothing for
 * articles with fewer than two sections: a one-item index is noise.
 */
import type { MarkdownHeading } from "astro";

export interface TocItem {
  id: string;
  name: string;
}

const MIN_ITEMS = 2;

export function tocItems(headings: MarkdownHeading[]): TocItem[] {
  const kept = headings.filter((h) => h.depth === 2 && h.slug && h.text.trim());
  if (kept.length < MIN_ITEMS) return [];
  return kept.map((h) => ({ id: h.slug, name: h.text.trim() }));
}
