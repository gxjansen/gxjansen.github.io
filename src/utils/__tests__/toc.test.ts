import { describe, expect, it } from "vitest";
import { tocItems } from "../toc";

const h = (depth: number, text: string, slug = text.toLowerCase()) => ({
  depth,
  text,
  slug,
});

describe("tocItems", () => {
  it("keeps h2 only", () => {
    const items = tocItems([
      h(1, "Title"),
      h(2, "Intro"),
      h(3, "Detail"),
      h(4, "Deep"),
      h(2, "Outro"),
    ]);
    expect(items).toEqual([
      { id: "intro", name: "Intro" },
      { id: "outro", name: "Outro" },
    ]);
  });

  it("returns nothing for fewer than two h2s", () => {
    expect(tocItems([])).toEqual([]);
    expect(tocItems([h(2, "Only")])).toEqual([]);
    expect(tocItems([h(2, "Only"), h(3, "A"), h(3, "B")])).toEqual([]);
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
