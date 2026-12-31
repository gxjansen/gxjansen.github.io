import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";

/**
 * Custom ID generator that strips "/index" suffix from directory-based content.
 * This matches the old slug behavior where src/content/post/my-post/index.mdx
 * had slug "my-post" instead of "my-post/index".
 */
function stripIndexId({ entry }: { entry: string }) {
  // Remove file extension first, then strip /index suffix
  const withoutExt = entry.replace(/\.(md|mdx)$/, "");
  return withoutExt.replace(/\/index$/, "");
}

/**
 * Presentation collection schema
 */
const presentations = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "src/content/presentations",
    generateId: stripIndexId,
  }),
  schema: ({ image }) =>
    z.object({
      isHidden: z.boolean(), // Make isHidden required and strictly boolean
      title: z.string().optional(), // Make title optional
      duration: z.string().optional(),
      intendedAudience: z.string().optional(),
      isWorkshop: z.boolean().default(false),
      isFeatured: z.boolean().default(false),
      image: image().optional(),
      slideshareKey: z.string().optional(),
      youtubeId: z.string().optional(),
      // Array of related event slugs for bi-directional relationship
      relatedEventSlugs: z.array(z.string()).default([]),
    }),
});

/**
 * Authors collection schema
 */
const authors = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "src/content/authors",
    generateId: stripIndexId,
  }),
  schema: ({ image }) =>
    z.object({
      name: z.string(),
      alternateName: z.string().optional(),
      email: z.string().optional(),
      website: z.string().optional(),

      // Social profiles (for sameAs schema)
      twitter: z.string().optional(),
      github: z.string().optional(),
      linkedin: z.string().optional(),
      bluesky: z.string().optional(),
      instagram: z.string().optional(),
      mastodon: z.string().optional(),
      sifa: z.string().optional(),
      youtube: z.string().optional(),

      // Visual identity
      avatar: image().optional(),

      // Professional information
      jobTitle: z.string().optional(),
      organization: z.string().optional(),
      organizationUrl: z.string().optional(),
      alumniOf: z.string().optional(), // Educational institution (schema.org alumniOf)

      // Expertise and credentials
      bio: z.string().optional(), // Detailed bio for profile page
      bioShort: z.string().optional(), // 1-2 sentence inline bio
      expertise: z.array(z.string()).default([]), // Areas of knowledge
      credentials: z.array(z.string()).default([]), // Certifications, degrees
      yearsOfExperience: z.number().optional(),

      // Authority signals
      awards: z.array(z.string()).default([]),
      publications: z
        .array(
          z.object({
            title: z.string(),
            url: z.string(),
            publication: z.string().optional(),
            date: z.string().optional(),
          }),
        )
        .default([]),
      speakingEngagements: z.array(z.string()).default([]),

      // Legacy fields (keep for backward compatibility)
      about: z.string().optional(), // Can deprecate in favor of bio
      authorLink: z.string().optional(), // Author profile URL
    }),
});

/**
 * Post collection schema (formerly blog)
 */
const post = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "src/content/post",
    generateId: stripIndexId,
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      pubDate: z.union([z.string(), z.date()]).transform((val) => {
        if (val instanceof Date) {
          return val.toISOString();
        }
        return new Date(val).toISOString();
      }),
      updatedDate: z
        .union([z.string(), z.date()])
        .transform((val) => {
          if (val instanceof Date) {
            return val.toISOString();
          }
          return new Date(val).toISOString();
        })
        .optional(),
      heroImage: image().optional(),
      // Which image to use as the OG / social-share card.
      //   "generated" (default) → the branded /og/article/<slug> card
      //   "hero"                → this post's heroImage (e.g. a hand-made
      //                           1200x630 series card)
      // Falls back to the generated card if "hero" is set but no heroImage
      // resolves. Only affects og:image / twitter:image, not the in-page cover.
      ogImage: z.enum(["generated", "hero"]).default("generated"),
      // Output format for the in-page hero cover. Default (unset) → webp, great
      // for photos. Set "png" for flat / gradient brand graphics (e.g. the
      // series cards) where lossy webp bands the smooth gradients; png is
      // lossless and supported everywhere.
      heroFormat: z.enum(["webp", "avif", "png"]).optional(),
      description: z.string().optional(),
      authors: z.array(z.string()).default([]),
      categories: z.array(z.string()).default([]),
      // Extra block at the end of the post; see RelatedBlock.astro. Posts in
      // the "Website Update(s)" category get the colophon block without it.
      related: z.array(z.enum(["colophon"])).default([]),
      // Optional series membership — lets episodes be queried as an ordered set
      // (used by /series/atproto/). Optional so standalone posts keep validating.
      series: z
        .object({
          name: z.string(), // e.g. "apps-as-views"
          episode: z.number(), // 1-based position in the series
          total: z.number(), // total episodes, for "Part N of M" labelling
        })
        .optional(),
      // Next-step CTA override: ordered target keys from src/data/paths.ts.
      // Without it the post uses its cluster's chain.
      next: z.array(z.string()).optional(),
      draft: z.boolean().default(false),
      // Bluesky AT URI for comments (e.g., "at://did:plc:xxx/app.bsky.feed.post/yyy")
      blueskyUri: z.string().optional(),
    }),
});

/**
 * Other pages collection schema
 */
const otherPages = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "src/content/otherPages",
    generateId: stripIndexId,
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    draft: z.boolean().default(false),
  }),
});

/**
 * Services collection schema
 */
const services = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "src/content/services",
    generateId: stripIndexId,
  }),
  schema: z.object({}),
});

export const collections = {
  presentations,
  authors,
  post, // Changed from 'blog' to 'post'
  otherPages,
  services,
};
