/**
 * Runs scripts/check-trailing-slashes.js so the Test job fails on an internal
 * link without a trailing slash (/about instead of /about/), which costs a
 * 301 through the trailing-slash rule in netlify.toml.
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");

describe("internal links", () => {
  it("end in a trailing slash in .astro and .mdx sources", () => {
    const result = spawnSync(
      process.execPath,
      [resolve(ROOT, "scripts/check-trailing-slashes.js")],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
  });
});
