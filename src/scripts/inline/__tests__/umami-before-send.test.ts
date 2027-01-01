// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import source from "../umami-before-send.js?raw";

type Hook = (
  type: string,
  payload: { url?: string; referrer?: string } | undefined,
) => unknown;

const load = (userAgent: string, webdriver = false): Hook => {
  Object.defineProperty(navigator, "webdriver", {
    value: webdriver,
    configurable: true,
  });
  Object.defineProperty(navigator, "userAgent", {
    value: userAgent,
    configurable: true,
  });
  new Function(source)();
  return (window as unknown as { umamiBeforeSend: Hook }).umamiBeforeSend;
};

describe("umamiBeforeSend", () => {
  let hook: Hook;
  beforeEach(() => {
    hook = load("Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0");
  });

  it("strips the AMA admin token from url and referrer", () => {
    expect(
      hook("event", {
        url: "/ama/q/abc?token=SECRET",
        referrer: "https://gui.do/ama/q/abc?token=SECRET",
      }),
    ).toEqual({ url: "/ama/q/abc", referrer: "https://gui.do/ama/q/abc" });
  });

  it("keeps other query strings such as UTM tags", () => {
    expect(hook("event", { url: "/post/x/?utm_source=bsky" })).toEqual({
      url: "/post/x/?utm_source=bsky",
      referrer: undefined,
    });
  });

  it("drops events from automated browsers", () => {
    expect(
      load("Mozilla/5.0 HeadlessChrome/140", false)("event", { url: "/" }),
    ).toBe(false);
    expect(load("Mozilla/5.0 Firefox/140", true)("event", { url: "/" })).toBe(
      false,
    );
  });
});
