/**
 * Every current item lands in a group on /uses: a category added on uses.at
 * must never make items disappear from the page.
 */
import { describe, it, expect } from "vitest";
import {
  categoryOrder,
  currentItems,
  displayCategories,
  otherCategory,
} from "../uses";

describe("uses groups", () => {
  it("puts every current item in a displayed group", () => {
    const shown = new Set(displayCategories);
    const lost = currentItems.filter(
      (i) => !shown.has(i.category || otherCategory),
    );
    expect(lost.map((i) => i.name)).toEqual([]);
  });

  it("keeps the fixed order first", () => {
    expect(displayCategories.slice(0, categoryOrder.length)).toEqual([
      ...categoryOrder,
    ]);
  });

  it("lists each group once", () => {
    expect(new Set(displayCategories).size).toBe(displayCategories.length);
  });
});
