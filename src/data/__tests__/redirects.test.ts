/**
 * Keeps every redirect to one hop. public/_redirects is the single source for
 * path redirects; the slash-page aliases from slashRedirects() are appended to
 * dist/_redirects by the Netlify adapter, so both are checked together.
 *
 * An internal target must be a final URL: it ends in a trailing slash (or is
 * a file, or passes a :splat through unchanged) and is not itself the source
 * of another rule. Otherwise a visitor takes two or three hops, or lands on a
 * redirect that points back.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { slashRedirects } from "../slashes";

interface Rule {
  from: string;
  to: string;
  status: number;
  origin: string;
}

const FILE = path.resolve(__dirname, "../../../public/_redirects");

function parseRedirects(text: string): Rule[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const [from, to, status] = line.split(/\s+/);
      return { from, to, status: Number(status), origin: "public/_redirects" };
    });
}

const fileRules = parseRedirects(fs.readFileSync(FILE, "utf8"));
const slashRules: Rule[] = Object.entries(slashRedirects()).map(
  ([from, { destination, status }]) => ({
    from,
    to: destination,
    status,
    origin: "slashRedirects()",
  }),
);
const rules = [...fileRules, ...slashRules];

const isExternal = (to: string) => /^https?:\/\//.test(to);

/** The path part of a target, without query or hash. */
const targetPath = (to: string) => to.split(/[?#]/)[0];

/** Netlify matches a source with or without its trailing slash. */
const normalizeSource = (from: string) =>
  from.length > 1 ? from.replace(/\/$/, "") : from;

/** A source pattern as a regex: `:name` is one segment, `*` is the rest. */
function sourceRegex(from: string): RegExp {
  const body = normalizeSource(from)
    .split(/(:[A-Za-z]+|\*)/)
    .map((part) => {
      if (part === "*") return ".*";
      if (part.startsWith(":")) return "[^/]+";
      return part.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return new RegExp(`^${body}/?$`);
}

/** Fill a target's placeholders with a sample segment. */
const sampleTarget = (to: string) =>
  targetPath(to).replace(/:[A-Za-z]+/g, "sample");

describe("redirects", () => {
  it("parses every rule in public/_redirects", () => {
    expect(fileRules.length).toBeGreaterThan(0);
    for (const rule of fileRules) {
      expect(rule.from, JSON.stringify(rule)).toMatch(/^\//);
      expect(rule.to, JSON.stringify(rule)).toBeTruthy();
      expect([200, 301, 302, 307, 308], rule.from).toContain(rule.status);
    }
  });

  it("has no duplicate sources", () => {
    const seen = new Map<string, string>();
    for (const rule of rules) {
      const key = normalizeSource(rule.from);
      expect(seen.get(key), `${rule.from} (${rule.origin})`).toBeUndefined();
      seen.set(key, rule.origin);
    }
  });

  it("points internal targets at a trailing-slash URL", () => {
    for (const rule of rules) {
      if (isExternal(rule.to)) continue;
      const p = targetPath(rule.to);
      const lastSegment = p.split("/").pop() ?? "";
      // Files (/rss.xml) and pass-through splats keep their own shape.
      if (lastSegment.includes(".") || lastSegment === ":splat") continue;
      expect(p, `${rule.from} -> ${rule.to} (${rule.origin})`).toMatch(/\/$/);
    }
  });

  it("never targets another redirect's source", () => {
    for (const rule of rules) {
      if (isExternal(rule.to)) continue;
      const target = sampleTarget(rule.to);
      for (const other of rules) {
        expect(
          sourceRegex(other.from).test(target),
          `${rule.from} -> ${rule.to} is itself redirected by ${other.from} (${other.origin})`,
        ).toBe(false);
      }
    }
  });
});
