import { getCollection, type CollectionEntry } from "astro:content";
import type { Accent } from "../data/homeContent";
import { formatShortDate } from "../utils/dates";
import { readingTimeShort } from "../utils/readingTime";
import { isPublished } from "./isPublished";

export type Post = CollectionEntry<"post">;

/** Sort comparator: newest `pubDate` first. */
export function byNewest(a: Post, b: Post): number {
  return (
    new Date(b.data.pubDate).getTime() - new Date(a.data.pubDate).getTime()
  );
}

/**
 * Published posts (see isPublished), newest first. Pass `filter` to narrow
 * the set further (e.g. one author).
 */
export async function getPublishedPosts(
  filter?: (post: Post) => boolean,
): Promise<Post[]> {
  const posts = await getCollection(
    "post",
    (post) => isPublished(post.data) && (!filter || filter(post)),
  );
  return posts.sort(byNewest);
}

/** The view model behind an article card on /, /post/ and category pages. */
export interface PostCard {
  title: string;
  description?: string;
  href: string;
  /** "Jan 15, 2024" */
  date: string;
  /** "7 min" */
  read: string;
  categories: string[];
  heroImage?: Post["data"]["heroImage"];
  accent: Accent;
}

export function toPostCard(post: Post, accent: Accent): PostCard {
  return {
    title: post.data.title,
    description: post.data.description,
    href: `/post/${post.id}/`,
    date: formatShortDate(post.data.pubDate),
    read: readingTimeShort(post.body),
    categories: post.data.categories,
    heroImage: post.data.heroImage,
    accent,
  };
}
