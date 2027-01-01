import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { getImage } from "astro:assets";
import { getCollection, getEntry, render } from "astro:content";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { loadRenderers } from "astro:container";
import { getContainerRenderer as getMDXRenderer } from "@astrojs/mdx/container-renderer";
import { getTranslatedData } from "@js/translationUtils";
import { defaultLocale } from "@config/siteSettings.json";
import { isPublished } from "../lib/isPublished";
import { feedHtml } from "../lib/rssContent";
import { ogImageForPath } from "../lib/og/routes";

/** Escapes a value for an XML attribute. */
function xmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** RSS 2.0 <author> needs an e-mail address: "x@gui.do (Guido X Jansen)". */
async function rssAuthor(authorIds: string[]): Promise<string | undefined> {
  for (const id of authorIds) {
    const author = await getEntry("authors", id);
    if (author?.data.email) return `${author.data.email} (${author.data.name})`;
  }
  return undefined;
}

export async function GET(context: APIContext) {
  const site = context.site!;
  // Exclude future-dated (scheduled) posts so the feed never leaks them early.
  const posts = await getCollection("post", ({ data }) => isPublished(data));

  // Sort posts by publication date in descending order
  const sortedPosts = posts.sort(
    (a, b) =>
      new Date(b.data.pubDate).getTime() - new Date(a.data.pubDate).getTime(),
  );

  const siteData = getTranslatedData("siteData", defaultLocale);

  // Full post bodies for <content:encoded>, rendered outside a page with the
  // container API. Posts use only Astro components (no framework islands), so
  // the MDX renderer is all it needs.
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getMDXRenderer()]),
  });

  const items = await Promise.all(
    sortedPosts.map(async (post) => {
      const link = `/post/${post.id}/`;
      const postUrl = new URL(link, site).href;
      const { Content } = await render(post);
      const content = feedHtml(
        await container.renderToString(Content),
        postUrl,
      );

      // Item image: the hero as a 1200px JPEG, else the post's share card.
      let media: { url: string; type: string; width?: number; height?: number };
      if (post.data.heroImage) {
        const hero = await getImage({
          src: post.data.heroImage,
          format: "jpeg",
          width: 1200,
        });
        media = {
          url: new URL(hero.src, site).href,
          type: "image/jpeg",
          width: Number(hero.attributes.width) || undefined,
          height: Number(hero.attributes.height) || undefined,
        };
      } else {
        media = {
          url: new URL(ogImageForPath(link), site).href,
          type: "image/png",
          width: 1200,
          height: 630,
        };
      }
      const size =
        media.width && media.height
          ? ` width="${media.width}" height="${media.height}"`
          : "";

      return {
        title: post.data.title,
        pubDate: new Date(post.data.pubDate),
        description: post.data.description,
        link,
        author: await rssAuthor(post.data.authors),
        categories: post.data.categories || [],
        content,
        customData: `<media:content url="${xmlAttr(media.url)}" medium="image" type="${media.type}"${size} />`,
      };
    }),
  );

  return rss({
    title: siteData.title,
    description: siteData.description,
    site,
    items,
    xmlns: {
      media: "http://search.yahoo.com/mrss/",
      atom: "http://www.w3.org/2005/Atom",
    },
    customData: `<language>en-gb</language>
      <atom:link href="${new URL("rss.xml", site).href}" rel="self" type="application/rss+xml" />
      <media:thumbnail url="${new URL("/og/home.png", site).href}" />
      <media:category>Technology</media:category>`,
  });
}
