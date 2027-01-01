import type { BlogData, Author } from "./types";

// utils
import { getTranslatedData } from "@js/translationUtils";
import { injectYears } from "@js/textUtils";
import { defaultLocale } from "@config/siteSettings.json";
import { isOnlineEvent } from "@utils/eventTitles";

// data - siteData.title should not change based on locale so this should be fine
const siteData = getTranslatedData("siteData", defaultLocale);

// Site origin without trailing slash. Astro sets import.meta.env.SITE from
// astro.config.mjs; the fallback keeps the module usable outside Astro (tests).
const SITE = (import.meta.env.SITE || "https://gui.do").replace(/\/$/, "");

/**
 * Canonical @id for Guido's Person node. Every schema on the site refers to
 * this id; the full node is emitted on every page by siteGraphGenerator().
 */
export const GUIDO_ID = "https://gui.do/about/#guido";

/** Authors collection entry that backs the canonical Person node. */
export const SITE_AUTHOR_ID = "gxjansen";

/**
 * Image metadata interface (compatible with Astro's getImage result)
 */
interface ImageMetadata {
  src: string;
  width?: number;
  height?: number;
  format?: string;
}

/**
 * Schema.org Person type for JSON-LD
 */
export interface PersonSchema {
  "@type": "Person";
  "@id": string;
  name: string;
  alternateName?: string;
  url: string;
  description?: string;
  image?: {
    "@type": "ImageObject";
    url: string;
    caption: string;
  };
  jobTitle?: string;
  worksFor?: {
    "@type": "Organization";
    name: string;
    url?: string;
  };
  alumniOf?: {
    "@type": "EducationalOrganization";
    name: string;
  };
  knowsAbout?: string[];
  award?: string[];
  email?: string;
  sameAs?: string[];
}

/** Resolves a possibly relative URL against the site origin. */
export function absoluteUrl(src: string, site: string = SITE): string {
  return new URL(src, `${site.replace(/\/$/, "")}/`).toString();
}

/** The @id of an author's Person node. The site author maps to GUIDO_ID. */
export function personIdFor(authorId: string, site: string = SITE): string {
  return authorId === SITE_AUTHOR_ID
    ? GUIDO_ID
    : `${site.replace(/\/$/, "")}/authors/${authorId}/#person`;
}

/**
 * Builds the Person node for an author from its authors-collection
 * frontmatter (src/content/authors/<id>/index.mdx). For the site author this
 * is the single canonical Person node of the site.
 */
export function buildPersonNode(
  author: Author,
  site: string = SITE,
): PersonSchema {
  const d = author.data;
  const origin = site.replace(/\/$/, "");
  const url = d.authorLink
    ? absoluteUrl(d.authorLink, origin)
    : `${origin}/authors/${author.id}/`;

  const person: PersonSchema = {
    "@type": "Person",
    "@id": personIdFor(author.id, origin),
    name: d.name,
    url,
  };

  if (d.alternateName) person.alternateName = d.alternateName;

  if (d.avatar && typeof d.avatar === "object" && "src" in d.avatar) {
    person.image = {
      "@type": "ImageObject",
      url: absoluteUrl(d.avatar.src, origin),
      caption: `Photo of ${d.name}`,
    };
  }

  const description = d.bioShort || d.bio;
  if (description) person.description = injectYears(description);

  if (d.jobTitle) person.jobTitle = d.jobTitle;

  if (d.organization) {
    person.worksFor = {
      "@type": "Organization",
      name: d.organization,
      ...(d.organizationUrl && { url: d.organizationUrl }),
    };
  }

  if (d.alumniOf) {
    person.alumniOf = { "@type": "EducationalOrganization", name: d.alumniOf };
  }

  if (d.expertise && d.expertise.length > 0) person.knowsAbout = d.expertise;
  if (d.awards && d.awards.length > 0) person.award = d.awards;
  if (d.email) person.email = d.email;

  // Profiles elsewhere that identify the same person. The person's own url
  // is not repeated here.
  const sameAs = [
    d.linkedin,
    d.github,
    d.bluesky,
    d.sifa,
    d.youtube,
    d.mastodon,
    d.instagram,
    d.twitter,
    d.website,
  ]
    .filter((link): link is string => Boolean(link))
    .map((link) => absoluteUrl(link, origin))
    .filter((link, i, all) => link !== url && all.indexOf(link) === i);
  if (sameAs.length > 0) person.sameAs = sameAs;

  return person;
}

function ldScript(data: unknown): string {
  return `<script type="application/ld+json">
${JSON.stringify(data, null, 2)}
</script>`;
}

/**
 * Site-wide graph emitted on every page: the WebSite node plus the canonical
 * Person node that all other schemas reference by GUIDO_ID.
 */
export function siteGraphGenerator(
  siteAuthor: Author,
  site: string = SITE,
): string {
  const origin = site.replace(/\/$/, "");
  const person = buildPersonNode(siteAuthor, origin);
  const inLanguage = "language" in siteData ? (siteData as any).language : "en";

  const website = {
    "@type": "WebSite",
    "@id": `${origin}/#website`,
    name: siteData.title,
    url: `${origin}/`,
    inLanguage,
    publisher: { "@id": person["@id"] },
    author: { "@id": person["@id"] },
    accessibilityAPI: "ARIA",
    accessibilityControl: [
      "fullKeyboardControl",
      "fullMouseControl",
      "fullTouchControl",
    ],
    accessibilityFeature: [
      "alternativeText",
      "structuralNavigation",
      "highContrastDisplay",
      "largePrint",
    ],
    accessibilityHazard: "none",
  };

  return ldScript({
    "@context": "https://schema.org",
    "@graph": [website, person],
  });
}

// ── Event (eventUtils Event shape) ──────────────────────────────────────────

/**
 * True when an event role makes Guido an organizer: "Main event organizer",
 * "Co-organizer", "Event host/moderator", "Podcast livestream host" and so
 * on. "Speaker" and "Panellist" are not.
 */
export function isOrganizerRole(role: string | undefined): boolean {
  return !!role && /organi[sz]|\bhost/i.test(role);
}

export interface EventData {
  id: string;
  name: string;
  date: string; // ISO string
  url?: string;
  city: string;
  country: string;
  topic?: string;
  role?: string;
  workshop?: boolean;
  loadedIcon?: { src: string } | null;
}

// ── Presentation (content collection entry data) ─────────────────────────────
export interface PresentationData {
  title?: string;
  duration?: string;
  intendedAudience?: string;
  isWorkshop?: boolean;
  image?: string;
  slideshareKey?: string;
  youtubeId?: string;
}

// ── Community (inline data from communities.astro) ───────────────────────────
export interface CommunityData {
  name: string;
  url?: string;
}

export interface BlogProps {
  type: "blog";
  postFrontmatter?: BlogData;
  image?: ImageMetadata;
  authors?: Author[];
  canonicalUrl?: URL;
}

export interface EventProps {
  type: "event";
  event: EventData;
  canonicalUrl: URL;
}

export interface EventListProps {
  type: "eventList";
  events: EventData[];
  canonicalUrl: URL;
}

export interface PresentationProps {
  type: "presentation";
  presentation: PresentationData;
  slug: string;
  canonicalUrl: URL;
}

export interface PresentationListProps {
  type: "presentationList";
  presentations: PresentationData[];
  slugs: string[];
  canonicalUrl: URL;
}

export interface CommunitiesProps {
  type: "communities";
  communities: CommunityData[];
  canonicalUrl: URL;
}

export type JsonLDProps =
  | BlogProps
  | EventProps
  | EventListProps
  | PresentationProps
  | PresentationListProps
  | CommunitiesProps;

export default function jsonLDGenerator(props: JsonLDProps) {
  const { type } = props;
  if (type === "blog") {
    const {
      postFrontmatter,
      image,
      authors = [],
      canonicalUrl,
    } = props as BlogProps;

    if (!postFrontmatter || !canonicalUrl) {
      return "";
    }

    // The site author is referenced by @id: the full node is on every page
    // (siteGraphGenerator). Any other author gets an embedded node.
    const authorNodes = authors.map((author) =>
      author.id === SITE_AUTHOR_ID
        ? { "@id": GUIDO_ID }
        : buildPersonNode(author),
    );
    const authorsJsonLd =
      authorNodes.length === 0
        ? { "@id": GUIDO_ID }
        : authorNodes.length === 1
          ? authorNodes[0]
          : authorNodes;

    const jsonLD: Record<string, any> = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": canonicalUrl.toString(),
        inLanguage: postFrontmatter.language || "en",
        accessibilityFeature: [
          "alternativeText",
          "readingOrder",
          "structuralNavigation",
          "tableOfContents",
          "highContrastDisplay",
          "largePrint",
          "taggedPDF",
        ],
        accessibilityHazard: "none",
        accessMode: ["textual", "visual"],
        accessModeSufficient: ["textual"],
      },
      url: canonicalUrl.toString(),
      inLanguage: postFrontmatter.language || "en",
      headline: postFrontmatter.title,
      description: postFrontmatter.description,
      author: authorsJsonLd,
      publisher: { "@id": GUIDO_ID },
      datePublished: postFrontmatter.pubDate,
      dateModified: postFrontmatter.updatedDate || postFrontmatter.pubDate,
      keywords: postFrontmatter.tags?.join(", "),
      articleSection: postFrontmatter.category || "Blog",
    };

    // Add image with accessibility attributes if it exists
    if (image && typeof image === "object" && "src" in image) {
      jsonLD["image"] = {
        "@type": "ImageObject",
        url: absoluteUrl(image.src),
        caption: postFrontmatter.imageCaption || postFrontmatter.title,
        description: postFrontmatter.imageAlt || postFrontmatter.description,
        width: image.width,
        height: image.height,
      };
    }

    return ldScript(jsonLD);
  }

  // ── Event detail page ──────────────────────────────────────────────────────
  if (type === "event") {
    const { event, canonicalUrl } = props as EventProps;
    const pageUrl = canonicalUrl.toString();
    const eventUrl = event.url || pageUrl;

    const description = [
      event.topic ? `Topic: ${event.topic}.` : "",
      event.role ? `Role: ${event.role}.` : "",
      event.workshop ? "Hands-on workshop." : "",
    ]
      .filter(Boolean)
      .join(" ");

    const online = isOnlineEvent(event);
    const address: Record<string, string> = {
      "@type": "PostalAddress",
      addressLocality: event.city,
    };
    if (event.country) address.addressCountry = event.country;

    const jsonLD: Record<string, any> = {
      "@context": "https://schema.org",
      "@type": "Event",
      "@id": pageUrl,
      name: event.name,
      startDate: event.date,
      location: online
        ? { "@type": "VirtualLocation", url: eventUrl }
        : {
            "@type": "Place",
            name: event.country
              ? `${event.city}, ${event.country}`
              : event.city,
            address,
          },
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: online
        ? "https://schema.org/OnlineEventAttendanceMode"
        : "https://schema.org/OfflineEventAttendanceMode",
      // The full Person node is on every page (siteGraphGenerator).
      performer: { "@id": GUIDO_ID },
      url: eventUrl,
    };

    // Guido organizes only the events where his role says so. The events
    // data doesn't name other organizers, so the rest get no organizer.
    if (isOrganizerRole(event.role)) {
      jsonLD["organizer"] = { "@id": GUIDO_ID };
    }

    if (description) {
      jsonLD["description"] = description;
    }

    if (
      event.loadedIcon &&
      typeof event.loadedIcon === "object" &&
      "src" in event.loadedIcon
    ) {
      jsonLD["image"] = absoluteUrl(event.loadedIcon.src);
    }

    return `<script type="application/ld+json">
${JSON.stringify(jsonLD, null, 2)}
</script>`;
  }

  // ── Events index page — ItemList ───────────────────────────────────────────
  if (type === "eventList") {
    const { events, canonicalUrl } = props as EventListProps;
    const site = import.meta.env.SITE;

    const jsonLD = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "@id": canonicalUrl.toString(),
      name: "Events",
      description: "Events where Guido X Jansen has spoken or presented.",
      itemListElement: events.map((event, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: event.name,
        url: `${site}/events/${event.id}/`,
      })),
    };

    return `<script type="application/ld+json">
${JSON.stringify(jsonLD, null, 2)}
</script>`;
  }

  // ── Presentation detail page ───────────────────────────────────────────────
  if (type === "presentation") {
    const { presentation, slug, canonicalUrl } = props as PresentationProps;
    const pageUrl = canonicalUrl.toString();

    const description = [
      presentation.intendedAudience
        ? `For: ${presentation.intendedAudience}.`
        : "",
      presentation.duration ? `Duration: ${presentation.duration}.` : "",
      presentation.isWorkshop ? "Workshop." : "",
    ]
      .filter(Boolean)
      .join(" ");

    const jsonLD: Record<string, any> = {
      "@context": "https://schema.org",
      "@type": "PresentationDigitalDocument",
      "@id": pageUrl,
      name: presentation.title || slug,
      headline: presentation.title || slug,
      url: pageUrl,
      author: { "@id": GUIDO_ID },
      creator: { "@id": GUIDO_ID },
    };

    if (description) {
      jsonLD["description"] = description;
    }

    if (presentation.image) {
      jsonLD["image"] = presentation.image;
      jsonLD["thumbnailUrl"] = presentation.image;
    }

    if (presentation.youtubeId) {
      jsonLD["video"] = {
        "@type": "VideoObject",
        "@id": `https://www.youtube.com/watch?v=${presentation.youtubeId}`,
        url: `https://www.youtube.com/watch?v=${presentation.youtubeId}`,
        embedUrl: `https://www.youtube.com/embed/${presentation.youtubeId}`,
        name: presentation.title || slug,
      };
    }

    return `<script type="application/ld+json">
${JSON.stringify(jsonLD, null, 2)}
</script>`;
  }

  // ── Presentations index page — ItemList ────────────────────────────────────
  if (type === "presentationList") {
    const { presentations, slugs, canonicalUrl } =
      props as PresentationListProps;
    const site = import.meta.env.SITE;

    const jsonLD = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "@id": canonicalUrl.toString(),
      name: "Presentations",
      description: "Presentations and workshops by Guido X Jansen.",
      itemListElement: presentations.map((p, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: p.title || slugs[index],
        url: `${site}/presentations/${slugs[index]}/`,
      })),
    };

    return `<script type="application/ld+json">
${JSON.stringify(jsonLD, null, 2)}
</script>`;
  }

  // ── Communities page — ItemList of Organizations ───────────────────────────
  if (type === "communities") {
    const { communities, canonicalUrl } = props as CommunitiesProps;

    const jsonLD = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "@id": canonicalUrl.toString(),
      name: "Communities",
      description:
        "Technical and developer communities built or contributed to by Guido X Jansen.",
      itemListElement: communities.map((community, index) => {
        const item: Record<string, any> = {
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Organization",
            name: community.name,
          },
        };
        if (community.url) {
          item["item"]["url"] = community.url;
        }
        return item;
      }),
    };

    return `<script type="application/ld+json">
${JSON.stringify(jsonLD, null, 2)}
</script>`;
  }

  return "";
}

/**
 * Generates a BreadcrumbList JSON-LD block from a URL pathname.
 * Returns an empty string for the root path.
 */
export function breadcrumbGenerator(pathname: string, site: string): string {
  // Normalize: strip trailing slash, then split
  const clean = pathname.replace(/\/$/, "");
  if (!clean || clean === "") {
    return "";
  }

  const segments = clean.split("/").filter(Boolean);
  if (segments.length === 0) {
    return "";
  }

  // Build breadcrumb items: Home + each path segment
  const items: Array<{
    "@type": "ListItem";
    position: number;
    name: string;
    item: string;
  }> = [
    {
      "@type": "ListItem",
      position: 1,
      name: "Home",
      item: site.replace(/\/$/, "") + "/",
    },
  ];

  let accumulated = "";
  for (let i = 0; i < segments.length; i++) {
    accumulated += "/" + segments[i];
    const name = segments[i]
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
    items.push({
      "@type": "ListItem",
      position: i + 2,
      name,
      item: site.replace(/\/$/, "") + accumulated + "/",
    });
  }

  const jsonLD = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items,
  };

  return `<script type="application/ld+json">
${JSON.stringify(jsonLD, null, 2)}
</script>`;
}
