import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * The desktop nav follows the WAI-ARIA APG disclosure navigation pattern:
 * a <nav> with a plain list, buttons with aria-expanded/aria-controls, and
 * panels that show only while their button is expanded. These checks read
 * the component sources, since the components aren't rendered in unit tests.
 */
const read = (file: string) =>
  readFileSync(`src/components/Nav/${file}`, "utf8");

const nav = read("Nav.astro");
const navLink = read("NavLink.astro");
const dropdown = read("NavDropdown/NavDropdown.astro");
const [dropdownMarkup] = dropdown.split("<style>");
const dropdownStyle = dropdown.slice(
  dropdown.indexOf("<style>"),
  dropdown.indexOf("</style>"),
);
const dropdownScript = dropdown.slice(dropdown.indexOf("<script>"));

describe("Nav", () => {
  it("keeps the skip link to the main content", () => {
    expect(nav).toMatch(/<a\s+href="#main-content"/);
    expect(nav).toContain("Skip to main content");
  });

  it("labels the desktop <nav> and uses a plain list", () => {
    expect(nav).toContain('aria-label="Main navigation"');
    for (const src of [nav, navLink, dropdown]) {
      expect(src).not.toMatch(/role="(menubar|menu|menuitem|none)"/);
    }
  });

  it("has no server-side reduced-motion checks (they never run)", () => {
    for (const src of [nav, dropdown]) {
      expect(src).not.toContain("shouldReduceMotion");
    }
    expect(nav).toContain("@media (prefers-reduced-motion: no-preference)");
  });
});

describe("NavDropdown", () => {
  it("renders a disclosure button that controls a list of links", () => {
    expect(dropdownMarkup).toMatch(
      /<button[^>]*type="button"[^>]*aria-expanded="false"[^>]*aria-controls=\{dropdownId\}/,
    );
    expect(dropdownMarkup).toMatch(/<ul\s+id=\{dropdownId\}/);
    expect(dropdownMarkup).not.toContain("aria-haspopup");
  });

  it("drops the old sr-only submenu hint", () => {
    expect(dropdownMarkup).not.toContain("press Enter to show submenu");
  });

  it("shows the panel only for aria-expanded, never for :focus-within or :hover", () => {
    expect(dropdownStyle).toContain(
      '[aria-expanded="true"] + .dropdown-content',
    );
    expect(dropdownStyle).not.toContain(":focus-within");
    expect(dropdownStyle).not.toContain(":hover");
    expect(dropdownStyle).toMatch(
      /\.dropdown-content \{\s*visibility: hidden;/,
    );
  });

  it("keeps motion inside a no-preference media query", () => {
    const [outside] = dropdownStyle.split(
      "@media (prefers-reduced-motion: no-preference)",
    );
    expect(outside).not.toMatch(/transition\s*:/);
  });

  it("closes on Escape, outside clicks and focus leaving", () => {
    expect(dropdownScript).toContain('e.key === "Escape"');
    expect(dropdownScript).toContain("this.button.focus()");
    expect(dropdownScript).toContain('addEventListener("pointerdown"');
    expect(dropdownScript).toContain('addEventListener("focusout"');
  });
});
