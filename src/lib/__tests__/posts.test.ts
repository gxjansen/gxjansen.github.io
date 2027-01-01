import { describe, expect, it, vi } from "vitest";

const entries = [
  {
    id: "older",
    body: "word ".repeat(500),
    data: {
      title: "Older",
      description: "An older post",
      pubDate: "2024-01-15T00:00:00.000Z",
      categories: ["AI", "Community"],
      authors: ["gxjansen"],
    },
  },
  {
    id: "newer",
    body: "short",
    data: {
      title: "Newer",
      pubDate: "2024-03-02T00:00:00.000Z",
      categories: [],
      authors: ["someone-else"],
    },
  },
  {
    id: "draft",
    body: "",
    data: {
      title: "Draft",
      draft: true,
      pubDate: "2024-02-01T00:00:00.000Z",
      categories: [],
    },
  },
  {
    id: "scheduled",
    body: "",
    data: {
      title: "Scheduled",
      pubDate: "2999-01-01T00:00:00.000Z",
      categories: [],
    },
  },
];

vi.mock("astro:content", () => ({
  getCollection: async (
    _name: string,
    filter?: (entry: (typeof entries)[number]) => boolean,
  ) => (filter ? entries.filter(filter) : [...entries]),
}));

const { getPublishedPosts, toPostCard } = await import("../posts");

describe("getPublishedPosts", () => {
  it("drops drafts and scheduled posts and sorts newest first", async () => {
    const posts = await getPublishedPosts();
    expect(posts.map((p) => p.id)).toEqual(["newer", "older"]);
  });

  it("applies an extra filter", async () => {
    const posts = await getPublishedPosts(
      ({ data }) => !!data.authors?.includes("gxjansen"),
    );
    expect(posts.map((p) => p.id)).toEqual(["older"]);
  });
});

describe("toPostCard", () => {
  it("builds the article card view model", async () => {
    const [, older] = await getPublishedPosts();
    expect(toPostCard(older, "iris")).toEqual({
      title: "Older",
      description: "An older post",
      href: "/post/older/",
      date: "Jan 15, 2024",
      read: "3 min",
      categories: ["AI", "Community"],
      heroImage: undefined,
      accent: "iris",
    });
  });
});
