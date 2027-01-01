/**
 * Turns a post's rendered HTML into feed-safe HTML for <content:encoded> in
 * /rss.xml (src/pages/rss.xml.ts).
 *
 * Feed readers show the HTML outside the site: no site CSS or JS, and
 * relative URLs resolve against the feed, not the post. So scripts, styles
 * and on-screen-only UI go, and every link and image URL becomes absolute.
 */
import { HTMLElement, parse as parseHtml } from "node-html-parser";

/** Elements that mean nothing (or can't run) in a feed reader. */
const REMOVE = [
  "script",
  "style",
  "noscript",
  "template",
  "button",
  "form",
  "iframe",
  "link",
  "meta",
  "[data-md-skip]",
  '[aria-hidden="true"]',
];

/** Attributes holding one URL. */
const URL_ATTRS = ["href", "src", "poster"] as const;

function absolute(value: string, baseUrl: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("#")) return value;
  try {
    return new URL(value, baseUrl).href;
  } catch {
    return value;
  }
}

/** "a.webp 400w, b.webp 800w" with each URL made absolute. */
function absoluteSrcset(value: string, baseUrl: string): string {
  return value
    .split(",")
    .map((candidate) => {
      const [url, ...descriptor] = candidate.trim().split(/\s+/);
      return [absolute(url, baseUrl), ...descriptor].join(" ");
    })
    .join(", ");
}

/**
 * Cleans rendered post HTML for a feed. `baseUrl` is the post's absolute URL;
 * relative URLs resolve against it.
 */
export function feedHtml(html: string, baseUrl: string): string {
  const root = parseHtml(html, { comment: false });

  for (const selector of REMOVE) {
    root.querySelectorAll(selector).forEach((el) => el.remove());
  }

  for (const el of root.querySelectorAll("*") as HTMLElement[]) {
    for (const attr of URL_ATTRS) {
      const value = el.getAttribute(attr);
      if (value) el.setAttribute(attr, absolute(value, baseUrl));
    }
    const srcset = el.getAttribute("srcset");
    if (srcset) el.setAttribute("srcset", absoluteSrcset(srcset, baseUrl));
    // Site-only presentation and script hooks.
    for (const name of Object.keys(el.attributes)) {
      if (name === "class" || name === "style" || name.startsWith("data-"))
        el.removeAttribute(name);
    }
  }

  return root.toString().trim();
}
