import { describe, expect, it } from "vitest";
import { feedHtml } from "../rssContent";

const base = "https://gui.do/post/my-post/";

describe("feedHtml", () => {
  it("makes links, images and srcset absolute", () => {
    const out = feedHtml(
      `<p><a href="/about/">About</a> <a href="#x">x</a> <a href="https://e.org/">e</a></p>` +
        `<img src="/_astro/a.webp" srcset="/_astro/a.webp 400w, /_astro/b.webp 800w" alt="A">` +
        `<img src="./local.png" alt="B">`,
      base,
    );
    expect(out).toContain('href="https://gui.do/about/"');
    expect(out).toContain('href="#x"');
    expect(out).toContain('href="https://e.org/"');
    expect(out).toContain('src="https://gui.do/_astro/a.webp"');
    expect(out).toContain(
      'srcset="https://gui.do/_astro/a.webp 400w, https://gui.do/_astro/b.webp 800w"',
    );
    expect(out).toContain('src="https://gui.do/post/my-post/local.png"');
  });

  it("drops scripts, styles, buttons and on-screen-only parts", () => {
    const out = feedHtml(
      `<p>Keep</p><script>x()</script><style>p{}</style><button>Play</button>` +
        `<div data-md-skip><p>Skip</p></div><span aria-hidden="true">*</span>` +
        `<iframe src="https://example.com"></iframe>`,
      base,
    );
    expect(out).toBe("<p>Keep</p>");
  });

  it("strips class, style and data attributes", () => {
    const out = feedHtml(
      `<p class="lead" style="color:red" data-x="1" id="keep">Hi</p>`,
      base,
    );
    expect(out).toBe('<p id="keep">Hi</p>');
  });
});
