/**
 * The using-lexicons importer loads src/data/uses.ts with plain Node (type
 * stripping, no bundler), so every runtime import in it must be resolvable
 * there: explicit .ts extensions and a JSON import attribute.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defaults, featured, items } from "../uses";

describe("uses.ts in plain Node", () => {
  it("loads and exposes items, featured and defaults", () => {
    const file = pathToFileURL(resolve(__dirname, "../uses.ts")).href;
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const m = await import(${JSON.stringify(file)}); console.log(m.items.length, m.featured.length, m.defaults.length);`,
      ],
      { encoding: "utf-8" },
    );
    // Same counts as the bundled module: the data changes daily, the loading must not.
    expect(out.trim()).toBe(
      `${items.length} ${featured.length} ${defaults.length}`,
    );
    expect(items.length).toBeGreaterThan(0);
  });
});
