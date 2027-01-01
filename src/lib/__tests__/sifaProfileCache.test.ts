import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { getCV } from "../sifaProfile";
import { resetPdsLoaderForTests } from "../pds/loader";

const profile = (titles: string[]) => ({
  did: "did:plc:45uheisi25szrjvjurfpritx",
  handle: "gui.do",
  displayName: "Guido X Jansen",
  headline: "Live headline",
  positions: titles.map((title, i) => ({
    title,
    company: `Company ${i}`,
    startedAt: `20${10 + i}-01`,
  })),
  education: [{ institution: "University", startedAt: "2002" }],
  skills: [{ name: "Community" }],
  projects: [],
  certifications: [],
  volunteering: [],
  honors: [],
  languages: [{ language: "Dutch", proficiency: "native" }],
});

const ok = (body: unknown) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
const down = () =>
  vi.fn(async () => {
    throw new TypeError("fetch failed");
  });

let cacheDir: string;
let warn: { mock: { calls: unknown[][] } };
const cacheFile = () => path.join(cacheDir, "sifa-profile--gui.do.json");
const fallbacks = () =>
  JSON.parse(fs.readFileSync(path.join(cacheDir, "fallbacks.json"), "utf8"));
const warned = () =>
  warn.mock.calls.map((c: unknown[]) => String(c[0])).join("\n");

beforeEach(() => {
  resetPdsLoaderForTests();
  cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "cv-cache-"));
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(cacheDir, { recursive: true, force: true });
  delete process.env.ALLOW_SHRINK;
});

describe("getCV", () => {
  it("builds from the live profile and caches it", async () => {
    const cv = await getCV({
      fetchImpl: ok(profile(["Role A", "Role B"])),
      cacheDir,
    });
    expect(cv.source).toBe("live");
    expect(cv.live).toBe(true);
    expect(cv.experience.map((x) => x.title)).toEqual(["Role B", "Role A"]);
    // An empty list section stays empty (no made-up fallback entries).
    expect(cv.projects).toEqual([]);
    const cached = JSON.parse(fs.readFileSync(cacheFile(), "utf8"));
    expect(cached.profile.headline).toBe("Live headline");
    expect(warn).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(cacheDir, "fallbacks.json"))).toBe(false);
  });

  it("serves the cached profile when sifa.id is down, with a warning and a recorded fallback", async () => {
    await getCV({ fetchImpl: ok(profile(["Role A"])), cacheDir });

    const cv = await getCV({ fetchImpl: down(), cacheDir });
    expect(cv.source).toBe("cache");
    expect(cv.live).toBe(false);
    expect(cv.headline).toBe("Live headline");
    expect(cv.experience.map((x) => x.title)).toEqual(["Role A"]);
    expect(warned()).toMatch(/SIFA APPVIEW UNREACHABLE/);
    expect(warned()).toMatch(/cached data fetched/);
    const [entry] = fallbacks();
    expect(entry.collection).toMatch(/Sifa profile/);
    expect(entry.reason).toMatch(/fetch failed/);
  });

  it("serves the cache on an HTTP error", async () => {
    await getCV({ fetchImpl: ok(profile(["Role A"])), cacheDir });
    const err = vi.fn(async () => new Response("oops", { status: 503 }));
    const cv = await getCV({ fetchImpl: err, cacheDir });
    expect(cv.source).toBe("cache");
    expect(fallbacks()[0].reason).toMatch(/503/);
  });

  it("keeps the cache when a live profile comes back emptied", async () => {
    await getCV({ fetchImpl: ok(profile(["Role A"])), cacheDir });
    const emptied = { ...profile([]), education: [], languages: [] };
    const cv = await getCV({ fetchImpl: ok(emptied), cacheDir });
    expect(cv.source).toBe("cache");
    expect(cv.experience).toHaveLength(1);
    expect(fallbacks()[0].reason).toMatch(/ALLOW_SHRINK/);
    // The last good copy is not overwritten.
    const cached = JSON.parse(fs.readFileSync(cacheFile(), "utf8"));
    expect(cached.profile.positions).toHaveLength(1);
  });

  it("uses the built-in FALLBACK, loudly, when there is no cache", async () => {
    const cv = await getCV({ fetchImpl: down(), cacheDir });
    expect(cv.source).toBe("fallback");
    expect(cv.name).toBe("Guido X Jansen");
    expect(cv.experience.length).toBeGreaterThan(0);
    expect(warned()).toMatch(/SIFA APPVIEW UNREACHABLE/);
    expect(warned()).toMatch(/built-in fallback data/);
    const [entry] = fallbacks();
    expect(entry.fetchedAt).toMatch(/never/);
    expect(fs.existsSync(cacheFile())).toBe(false);
  });
});
