// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

let reduce = false;

function wrapperHTML() {
  return `
    <div data-loop-video>
      <video controls loop muted playsinline aria-label="Clip"></video>
      <button type="button" aria-label="Play video" data-loop-video-toggle hidden></button>
    </div>`;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeAll(async () => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("reduce") ? reduce : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;

  // jsdom has no media playback: fake it and fire the real events.
  Object.defineProperty(HTMLMediaElement.prototype, "paused", {
    configurable: true,
    get() {
      return !(this as HTMLMediaElement & { _playing?: boolean })._playing;
    },
  });
  HTMLMediaElement.prototype.play = function () {
    (this as HTMLMediaElement & { _playing?: boolean })._playing = true;
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  };
  HTMLMediaElement.prototype.pause = function () {
    (this as HTMLMediaElement & { _playing?: boolean })._playing = false;
    this.dispatchEvent(new Event("pause"));
  };

  const { bindLoopingVideos } = await import("../loopingVideo");
  bindLoopingVideos();
});

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("bindLoopingVideos", () => {
  it("swaps native controls for the button and plays without reduced motion", async () => {
    reduce = false;
    document.body.innerHTML = wrapperHTML();
    await tick();
    const video = document.querySelector("video")!;
    const button = document.querySelector<HTMLButtonElement>("button")!;
    expect(video.hasAttribute("controls")).toBe(false);
    expect(button.hidden).toBe(false);
    expect(video.paused).toBe(false);
    expect(button.getAttribute("aria-label")).toBe("Pause video");
  });

  it("does not play under reduced motion, and the button plays and pauses", async () => {
    reduce = true;
    document.body.innerHTML = wrapperHTML();
    await tick();
    const video = document.querySelector("video")!;
    const button = document.querySelector<HTMLButtonElement>("button")!;
    expect(video.paused).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("Play video");

    button.click();
    expect(video.paused).toBe(false);
    expect(button.getAttribute("aria-label")).toBe("Pause video");

    button.click();
    expect(video.paused).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("Play video");
  });
});
