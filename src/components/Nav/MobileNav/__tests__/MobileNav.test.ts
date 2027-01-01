import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * The mobile drawer is a native modal <dialog>: showModal() moves focus in,
 * traps Tab, makes the page behind it inert and closes on Escape. These
 * checks read the component source, since it isn't rendered in unit tests.
 */
const dir = "src/components/Nav/MobileNav";
const source = readFileSync(`${dir}/MobileNav.astro`, "utf8");
const dropdown = readFileSync(`${dir}/MobileNavDropdown.astro`, "utf8");

describe("MobileNav", () => {
  it("opens a labelled modal dialog from the burger button", () => {
    expect(source).toMatch(
      /<button\s+id="mobile-nav__burger"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"[^>]*aria-controls="mobile-nav__content"/,
    );
    expect(source).toMatch(
      /<dialog\s+id="mobile-nav__content"[^>]*aria-label="Navigation menu"/,
    );
    expect(source).toContain("dialog.showModal()");
  });

  it("returns focus to the burger when the dialog closes", () => {
    expect(source).toMatch(
      /addEventListener\("close",[\s\S]*?burger\.focus\(\)/,
    );
  });

  it("closes from the close button and the backdrop", () => {
    expect(source).toMatch(
      /closeBtn\.addEventListener\("click", \(\) => dialog\.close\(\)\)/,
    );
    expect(source).toContain("e.target !== dialog");
  });

  it("slides only without a reduced-motion preference", () => {
    const [outside] = source.split(
      "@media (prefers-reduced-motion: no-preference)",
    );
    expect(outside.slice(outside.indexOf("<style>"))).not.toMatch(
      /transition\s*:/,
    );
  });

  it("has no custom backdrop button any more", () => {
    expect(source).not.toContain("mobile-nav__backdrop");
  });

  it("uses plain disclosure buttons for sub-lists", () => {
    expect(dropdown).toContain('aria-expanded="false"');
    expect(dropdown).not.toContain("aria-haspopup");
  });
});
