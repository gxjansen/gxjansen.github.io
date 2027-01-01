import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import jsonLDGenerator, {
  GUIDO_ID,
  SITE_AUTHOR_ID,
  absoluteUrl,
  buildPersonNode,
  personIdFor,
  siteGraphGenerator,
} from "../jsonLD";
import type { Author } from "../types";

// translationUtils imports astro:i18n, which only exists inside Astro.
vi.mock("@js/translationUtils", () => ({
  getTranslatedData: () => ({ title: "Guido X Jansen" }),
}));

const SITE = "https://gui.do";

// Mirrors the fields of src/content/authors/gxjansen/index.mdx that feed the
// Person node; the last describe block checks the real frontmatter.
const siteAuthor: Author = {
  id: SITE_AUTHOR_ID,
  data: {
    name: "Guido X Jansen",
    alternateName: "Guido Jansen",
    email: "x@gui.do",
    authorLink: "https://gui.do",
    avatar: {
      src: "/_astro/avatar.abc123.webp",
      width: 400,
      height: 400,
      format: "webp",
    },
    jobTitle: "Community builder & cognitive psychologist",
    organization: "Singi Labs",
    organizationUrl: "https://singi.dev/",
    alumniOf: "Utrecht University",
    bioShort:
      "Community strategist with {years}+ years building technical ecosystems.",
    expertise: ["Community Building"],
    credentials: [],
    awards: ["Magento Master 2019"],
    publications: [],
    speakingEngagements: [],
    linkedin: "https://www.linkedin.com/in/guidoxjansen/",
    github: "https://github.com/gxjansen",
    bluesky: "https://bsky.app/profile/gui.do",
    sifa: "https://sifa.id/p/gui.do",
    youtube: "https://www.youtube.com/@gxjansen",
  },
};

/** Parses every JSON-LD script block out of an HTML string. */
function parseBlocks(html: string): any[] {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  return [...html.matchAll(re)].map((m) => JSON.parse(m[1]));
}

/** Walks a JSON-LD value and collects full Person nodes and @id references. */
function collect(value: any, persons: any[] = [], refs: string[] = []) {
  if (Array.isArray(value)) {
    value.forEach((v) => collect(v, persons, refs));
  } else if (value && typeof value === "object") {
    if (value["@type"] === "Person") persons.push(value);
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "@id") refs.push(value["@id"]);
    keys.forEach((k) => collect(value[k], persons, refs));
  }
  return { persons, refs };
}

function blogHtml(authors: Author[] = [siteAuthor]) {
  return jsonLDGenerator({
    type: "blog",
    postFrontmatter: {
      title: "A post",
      description: "About things",
      pubDate: new Date("2026-01-02T00:00:00Z"),
      tags: ["community"],
    } as any,
    image: { src: "/_astro/hero.xyz.jpg", width: 1200, height: 630 },
    authors,
    canonicalUrl: new URL("/post/a-post/", SITE),
  });
}

describe("buildPersonNode", () => {
  const person = buildPersonNode(siteAuthor, SITE);

  it("uses the canonical @id for the site author", () => {
    expect(person["@id"]).toBe(GUIDO_ID);
    expect(personIdFor(SITE_AUTHOR_ID, SITE)).toBe(GUIDO_ID);
    expect(personIdFor("someone", SITE)).toBe(
      "https://gui.do/authors/someone/#person",
    );
  });

  it("works for Singi Labs at its own URL", () => {
    expect(person.jobTitle).toBe("Community builder & cognitive psychologist");
    expect(person.worksFor).toEqual({
      "@type": "Organization",
      name: "Singi Labs",
      url: "https://singi.dev/",
    });
  });

  it("emits absolute URLs and an injected years figure", () => {
    expect(person.url).toBe("https://gui.do/");
    expect(person.image?.url).toBe("https://gui.do/_astro/avatar.abc123.webp");
    expect(person.description).not.toContain("{years}");
    for (const link of person.sameAs ?? []) {
      expect(link).toMatch(/^https:\/\//);
    }
  });

  it("keeps the full sameAs list without repeating its own url", () => {
    expect(person.sameAs).toEqual([
      "https://www.linkedin.com/in/guidoxjansen/",
      "https://github.com/gxjansen",
      "https://bsky.app/profile/gui.do",
      "https://sifa.id/p/gui.do",
      "https://www.youtube.com/@gxjansen",
    ]);
  });
});

describe("absoluteUrl", () => {
  it("resolves relative paths against the site and keeps absolute ones", () => {
    expect(absoluteUrl("/x.jpg", SITE)).toBe("https://gui.do/x.jpg");
    expect(absoluteUrl("https://cdn.example/x.jpg", SITE)).toBe(
      "https://cdn.example/x.jpg",
    );
  });
});

describe("page JSON-LD", () => {
  const siteGraph = siteGraphGenerator(siteAuthor, SITE);

  // Homepage / about / author pages carry the site graph; posts add a
  // BlogPosting block next to it.
  const pages = {
    general: siteGraph,
    post: siteGraph + blogHtml(),
  };

  for (const [name, html] of Object.entries(pages)) {
    it(`${name}: one Person node, every reference resolves`, () => {
      const blocks = parseBlocks(html);
      const { persons, refs } = collect(blocks);
      expect(persons).toHaveLength(1);
      expect(persons[0]["@id"]).toBe(GUIDO_ID);
      const ids = new Set(
        blocks.flatMap((b) => (b["@graph"] ?? [b]).map((n: any) => n["@id"])),
      );
      for (const ref of refs) expect(ids.has(ref)).toBe(true);
      expect(html).not.toContain("Spryker");
      expect(html).not.toContain("Evangelist");
    });
  }

  it("BlogPosting references the canonical Person as author and publisher", () => {
    const [post] = parseBlocks(blogHtml());
    expect(post["@type"]).toBe("BlogPosting");
    expect(post.author).toEqual({ "@id": GUIDO_ID });
    expect(post.publisher).toEqual({ "@id": GUIDO_ID });
    expect(post.url).toBe("https://gui.do/post/a-post/");
    expect(post.image.url).toBe("https://gui.do/_astro/hero.xyz.jpg");
    expect(post).not.toHaveProperty("wordCount");
  });

  it("BlogPosting without authors still points at the canonical Person", () => {
    const [post] = parseBlocks(blogHtml([]));
    expect(post.author).toEqual({ "@id": GUIDO_ID });
  });
});

describe("authors frontmatter", () => {
  const mdx = readFileSync(
    resolve(process.cwd(), "src/content/authors/gxjansen/index.mdx"),
    "utf8",
  );
  const frontmatter = mdx.split("---")[1];

  it("names Singi Labs at singi.dev and no former employer", () => {
    expect(frontmatter).toMatch(/^organization: Singi Labs$/m);
    expect(frontmatter).toMatch(/^organizationUrl: https:\/\/singi\.dev\/$/m);
    expect(frontmatter).not.toMatch(/^(jobTitle|organization).*Spryker/m);
  });
});

describe("Event JSON-LD", () => {
  const canonicalUrl = new URL("https://gui.do/events/x/");
  const baseEvent = {
    id: "x",
    name: "Spryker User Group",
    date: "2024-05-28",
    url: "https://example.com/event",
    city: "Online event",
    country: "",
    topic: "",
    role: "Speaker",
    workshop: false,
    loadedIcon: { src: "/_astro/spryker.webp" },
  };
  const parse = (event: typeof baseEvent) =>
    JSON.parse(
      jsonLDGenerator({ type: "event", event, canonicalUrl })
        .replace(/^<script[^>]*>/, "")
        .replace(/<\/script>$/, ""),
    );

  it("marks online events as virtual, without a postal address", () => {
    const ld = parse(baseEvent);
    expect(ld.location).toEqual({
      "@type": "VirtualLocation",
      url: "https://example.com/event",
    });
    expect(ld.eventAttendanceMode).toBe(
      "https://schema.org/OnlineEventAttendanceMode",
    );
    expect(JSON.stringify(ld)).not.toContain("PostalAddress");
  });

  it("gives in-person events a place with address", () => {
    const ld = parse({ ...baseEvent, city: "Delft", country: "NL" });
    expect(ld.location["@type"]).toBe("Place");
    expect(ld.location.address).toEqual({
      "@type": "PostalAddress",
      addressLocality: "Delft",
      addressCountry: "NL",
    });
    expect(ld.eventAttendanceMode).toBe(
      "https://schema.org/OfflineEventAttendanceMode",
    );
  });

  it("names Guido as organizer only for organizer and host roles", () => {
    expect(parse(baseEvent).organizer).toBeUndefined();
    expect(
      parse({ ...baseEvent, role: "Main event organizer" }).organizer,
    ).toEqual({
      "@id": GUIDO_ID,
    });
    expect(
      parse({ ...baseEvent, role: "Event host/moderator" }).organizer,
    ).toEqual({ "@id": GUIDO_ID });
  });

  it("references the canonical Person as performer and uses absolute images", () => {
    const ld = parse(baseEvent);
    expect(ld.performer).toEqual({ "@id": GUIDO_ID });
    expect(ld.image).toBe("https://gui.do/_astro/spryker.webp");
  });
});
