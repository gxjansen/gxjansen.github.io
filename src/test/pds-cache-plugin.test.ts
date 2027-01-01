/**
 * netlify/plugins/pds-cache: keeps .pds-cache/ in the Netlify build cache and
 * turns the loader's fallbacks.json into a deploy notice. Runs in a temp dir
 * with fake `utils.cache` and `utils.status`.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  onPostBuild,
  onPreBuild,
} from "../../netlify/plugins/pds-cache/index.js";

const FALLBACKS = ".pds-cache/fallbacks.json";

function fakeUtils(restored = true) {
  return {
    cache: {
      restore: vi.fn(async () => restored),
      save: vi.fn(async () => true),
    },
    status: { show: vi.fn() },
  };
}

let cwd: string;
let dir: string;

beforeEach(() => {
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), "pds-cache-"));
  process.chdir(dir);
  mkdirSync(".pds-cache");
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("onPreBuild", () => {
  it("restores .pds-cache and drops the last build's fallbacks", async () => {
    writeFileSync(FALLBACKS, "[]");
    const utils = fakeUtils(true);
    await onPreBuild({ utils });
    expect(utils.cache.restore).toHaveBeenCalledWith(".pds-cache");
    expect(console.log).toHaveBeenCalledWith(
      "pds-cache: restored last good PDS data",
    );
    expect(existsSync(FALLBACKS)).toBe(false);
  });

  it("logs a first build without a cache", async () => {
    const utils = fakeUtils(false);
    await onPreBuild({ utils });
    expect(console.log).toHaveBeenCalledWith(
      "pds-cache: no cached PDS data yet",
    );
  });
});

describe("onPostBuild", () => {
  it("saves the cache without a notice when nothing fell back", async () => {
    const utils = fakeUtils();
    await onPostBuild({ utils });
    expect(utils.status.show).not.toHaveBeenCalled();
    expect(utils.cache.save).toHaveBeenCalledWith(".pds-cache");
  });

  it("shows no notice for an empty fallbacks list", async () => {
    writeFileSync(FALLBACKS, "[]");
    const utils = fakeUtils();
    await onPostBuild({ utils });
    expect(utils.status.show).not.toHaveBeenCalled();
    expect(utils.cache.save).toHaveBeenCalledOnce();
  });

  it("turns fallbacks into a deploy notice, then clears them", async () => {
    writeFileSync(
      FALLBACKS,
      JSON.stringify([
        {
          collection: "id.sifa.profile.honor",
          fetchedAt: "2026-12-30T10:00:00Z",
          reason: "fetch failed",
        },
        {
          collection: "dev.keytrace.claim",
          fetchedAt: "2026-12-29T10:00:00Z",
          reason: "records dropped",
        },
      ]),
    );
    const utils = fakeUtils();
    await onPostBuild({ utils });
    expect(utils.status.show).toHaveBeenCalledOnce();
    const notice = utils.status.show.mock.calls[0][0];
    expect(notice.title).toMatch(/built from cached data/);
    expect(notice.summary).toMatch(/^2 collection\(s\)/);
    expect(notice.text).toBe(
      "- id.sifa.profile.honor: cached copy from 2026-12-30T10:00:00Z (fetch failed)\n" +
        "- dev.keytrace.claim: cached copy from 2026-12-29T10:00:00Z (records dropped)",
    );
    // fallbacks.json must not end up in the saved cache.
    expect(existsSync(FALLBACKS)).toBe(false);
    expect(utils.cache.save).toHaveBeenCalledWith(".pds-cache");
  });

  it("ignores an unreadable fallbacks file", async () => {
    writeFileSync(FALLBACKS, "not json");
    const utils = fakeUtils();
    await onPostBuild({ utils });
    expect(utils.status.show).not.toHaveBeenCalled();
    expect(utils.cache.save).toHaveBeenCalledOnce();
  });
});
