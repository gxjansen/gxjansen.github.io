import { describe, expect, it } from "vitest";
import { tocItems } from "../toc";

const h = (depth: number, text: string, slug = text.toLowerCase()) => ({
  depth,
  text,
  slug,
});

describe("tocItems", () => {
  it("keeps h2 and h3, drops h1 and h4+", () => {
    const items = tocItems([
      h(1, "Title"),
      h(2, "Intro"),
      h(3, "Detail"),
      h(4, "Deep"),
      h(2, "Outro"),
    ]);
    expect(items.map((i) => i.id)).toEqual(["intro", "detail", "outro"]);
  });

  it("marks headings deeper than the shallowest level as sub", () => {
    const items = tocItems([h(2, "A"), h(3, "B"), h(2, "C")]);
    expect(items).toEqual([
      { id: "a", name: "A" },
      { id: "b", name: "B", sub: true },
      { id: "c", name: "C" },
    ]);
  });

  it("treats h3-only articles as top level", () => {
    const items = tocItems([h(3, "A"), h(3, "B")]);
    expect(items.every((i) => !i.sub)).toBe(true);
  });

  it("returns nothing for fewer than two usable headings", () => {
    expect(tocItems([])).toEqual([]);
    expect(tocItems([h(2, "Only")])).toEqual([]);
    expect(tocItems([h(1, "Title"), h(2, "Only")])).toEqual([]);
  });

  it("skips headings without a slug or text", () => {
    const items = tocItems([
      h(2, "A"),
      h(2, "", "b"),
      h(2, "C", ""),
      h(2, "D"),
    ]);
    expect(items.map((i) => i.id)).toEqual(["a", "d"]);
  });

  it("trims heading text", () => {
    const items = tocItems([h(2, "  A  ", "a"), h(2, "B")]);
    expect(items[0].name).toBe("A");
  });
});
