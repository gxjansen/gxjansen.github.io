import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { OFFSITE_TARGETS } from "../offsiteTargets";

const REDIRECTS = fs.readFileSync(
  path.resolve(__dirname, "../../../public/_redirects"),
  "utf8",
);

/** Destination of the public/_redirects rule for an exact path. */
function destination(from: string): string | undefined {
  for (const line of REDIRECTS.split("\n")) {
    const [source, to] = line.trim().split(/\s+/);
    if (source === from) return to;
  }
  return undefined;
}

describe("OFFSITE_TARGETS", () => {
  it.each(Object.entries(OFFSITE_TARGETS))(
    "/%s matches its public/_redirects destination",
    (slug, url) => {
      expect(destination(`/${slug}`)).toBe(url);
    },
  );
});
