import { describe, it, expect, vi } from "vitest";
import { existsSync } from "node:fs";
import { devRoutes, DEV_ROUTES } from "../integrations/dev-routes";

function setup(onNetlify: boolean) {
  const injectRoute = vi.fn();
  const hook = devRoutes(onNetlify).hooks["astro:config:setup"];
  // Only the two fields the hook uses; the rest of the setup API is unused.
  hook?.({ injectRoute, logger: { info: vi.fn() } } as never);
  return injectRoute;
}

describe("dev-only /internal routes", () => {
  it("are left out of every Netlify build (production, previews, branches)", () => {
    expect(setup(true)).not.toHaveBeenCalled();
  });

  it("are injected outside Netlify (local dev and builds, CI)", () => {
    expect(setup(false)).toHaveBeenCalledTimes(DEV_ROUTES.length);
  });

  it("reads NETLIFY from the environment by default", () => {
    vi.stubEnv("NETLIFY", "true");
    const injectRoute = vi.fn();
    devRoutes().hooks["astro:config:setup"]?.({
      injectRoute,
      logger: { info: vi.fn() },
    } as never);
    vi.unstubAllEnvs();
    expect(injectRoute).not.toHaveBeenCalled();
  });

  it.each(DEV_ROUTES)("$pattern points at an existing file", (route) => {
    expect(existsSync(route.entrypoint)).toBe(true);
  });
});
