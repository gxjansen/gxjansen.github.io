import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Astro doesn't hash `is:inline` scripts into the CSP. Every
 * `<script is:inline set:html={code} />` needs a matching
 * `Astro.csp?.insertScriptHash(scriptHash(code))` in the same file, or the
 * script is blocked wherever the CSP is sent as a header (on-demand pages).
 * Data blocks (`type="application/ld+json"`) don't run, so CSP ignores them.
 */
function astroFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".astro"))
    .map((file) => join(dir, file));
}

const INLINE_SCRIPT =
  /<script\b([^>]*\bis:inline\b[^>]*)\bset:html=\{([^}]+)\}/g;
const DATA_BLOCK = /\btype=["'](?!(?:text|application)\/javascript|module)/;

const inlineScripts = astroFiles("src").flatMap((file) => {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(INLINE_SCRIPT)]
    .filter((m) => !DATA_BLOCK.test(m[1]))
    .map((m) => ({ file, expr: m[2].trim(), source }));
});

describe("inline script CSP hashes", () => {
  it("finds the inline scripts", () => {
    // Guards against the regex silently matching nothing.
    expect(inlineScripts.length).toBeGreaterThanOrEqual(4);
  });

  it.each(inlineScripts.map((s) => [`${s.file}: ${s.expr}`, s] as const))(
    "%s has a matching insertScriptHash",
    (_label, { expr, source }) => {
      const escaped = expr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(source).toMatch(
        new RegExp(
          `insertScriptHash\\(\\s*scriptHash\\(\\s*${escaped}\\s*\\)\\s*\\)`,
        ),
      );
    },
  );
});
