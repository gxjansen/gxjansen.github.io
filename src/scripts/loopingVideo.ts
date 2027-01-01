/**
 * Behaviour for <LoopingVideo> (src/components/LoopingVideo/LoopingVideo.astro).
 *
 * Each [data-loop-video] wrapper holds a muted, looping <video> rendered with
 * native controls and no autoplay. Once JS runs this:
 *  - swaps the native controls for the wrapper's pause/play button,
 *  - starts playback unless the visitor prefers reduced motion (WCAG 2.2.2),
 *  - keeps the button's label in step with the video.
 *
 * Videos can arrive after load (the homepage swaps in a fetched feed, /now
 * streams a server island), so clicks are delegated and new wrappers are
 * picked up with a MutationObserver. Safe to call more than once.
 */

const WRAPPER = "[data-loop-video]";
const READY = "loopVideoReady";

interface LoopWindow extends Window {
  __loopingVideosBound?: boolean;
}

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function sync(wrapper: HTMLElement, video: HTMLVideoElement) {
  const button = wrapper.querySelector<HTMLButtonElement>(
    "[data-loop-video-toggle]",
  );
  if (!button) return;
  const playing = !video.paused;
  button.setAttribute("aria-label", playing ? "Pause video" : "Play video");
  wrapper.dataset.playing = String(playing);
}

function setup(wrapper: HTMLElement) {
  if (wrapper.dataset[READY]) return;
  const video = wrapper.querySelector("video");
  const button = wrapper.querySelector<HTMLButtonElement>(
    "[data-loop-video-toggle]",
  );
  if (!video || !button) return;
  wrapper.dataset[READY] = "true";

  video.removeAttribute("controls");
  button.hidden = false;
  video.addEventListener("play", () => sync(wrapper, video));
  video.addEventListener("pause", () => sync(wrapper, video));
  sync(wrapper, video);

  if (!reducedMotion()) {
    // Muted inline playback is allowed without a gesture; if a browser still
    // refuses, the button shows "Play video".
    video.play().catch(() => sync(wrapper, video));
  }
}

function scan(root: ParentNode) {
  if (root instanceof HTMLElement && root.matches(WRAPPER)) setup(root);
  root.querySelectorAll<HTMLElement>(WRAPPER).forEach(setup);
}

export function bindLoopingVideos() {
  const w = window as LoopWindow;
  if (w.__loopingVideosBound) return;
  w.__loopingVideosBound = true;

  document.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>(
      "[data-loop-video-toggle]",
    );
    const wrapper = button?.closest<HTMLElement>(WRAPPER);
    const video = wrapper?.querySelector("video");
    if (!video) return;
    event.preventDefault();
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });

  // Turning on reduced motion mid-visit stops everything that is playing.
  window
    .matchMedia("(prefers-reduced-motion: reduce)")
    .addEventListener("change", (e) => {
      if (!e.matches) return;
      document
        .querySelectorAll<HTMLVideoElement>(`${WRAPPER} video`)
        .forEach((v) => v.pause());
    });

  scan(document);
  new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLElement) scan(n);
      });
    }
  }).observe(document.body, { childList: true, subtree: true });
}
