import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  MARKDOWN_EXEMPT_PATHS,
  extractMarkdown,
  findDuplicateTitles,
  findMarkdownGaps,
  inLlmsFull,
  pageFrontmatter,
  stripGeneratedLinkRules,
  withFrontmatter,
  writeHeadersFile,
} from "../markdown-endpoints";

const page = (main: string, title = "Now | Guido X Jansen") =>
  `<!doctype html><html><head><title>${title}</title></head><body>` +
  `<nav>site nav</nav><main id="main-content">${main}</main>` +
  `<footer>footer</footer></body></html>`;

const convert = (main: string, url = "https://gui.do/now/") =>
  extractMarkdown(page(main), "now/index.html", url);

describe("extractMarkdown", () => {
  it("uses the page H1 once and drops the kicker line before it", () => {
    const md = convert(
      `<header><p class="font-hand">where my head's at</p><h1>Now</h1>` +
        `<p>Updated today</p></header>`,
    );
    expect(md.match(/^# /gm)).toHaveLength(1);
    expect(md.startsWith("# Now")).toBe(true);
    expect(md).not.toContain("where my head");
    expect(md).toContain("Updated today");
  });

  it("falls back to the <title> when the page has no H1", () => {
    const md = convert(`<p>Body only</p>`);
    expect(md.startsWith("# Now\n\nBody only")).toBe(true);
  });

  it("keeps the space after inline elements followed by a line break", () => {
    const md = convert(
      `<h1>Now</h1><ul><li><strong>Family.</strong>\n    The good kind</li></ul>` +
        `<p>I use <a href="https://umami.is/">Umami</a>\n  for analytics.</p>`,
    );
    expect(md).toContain("**Family.** The good kind");
    expect(md).toContain("[Umami](https://umami.is/) for analytics");
  });

  it("keeps newlines inside code blocks", () => {
    const md = convert(`<h1>Now</h1><pre><code>a\nb</code></pre>`);
    expect(md).toContain("a\nb");
  });

  it("strips buttons, forms, decorative images and data-md-skip elements", () => {
    const md = convert(
      `<h1>Now</h1><p>Keep</p><button>Save as PDF</button>` +
        `<form><label>Email</label><input></form>` +
        `<img src="/a.webp" alt=""><img src="/b.webp" alt="A photo">` +
        `<div data-md-skip><p>Show only</p></div>`,
    );
    expect(md).toContain("Keep");
    expect(md).not.toContain("Save as PDF");
    expect(md).not.toContain("Email");
    expect(md).not.toContain("a.webp");
    expect(md).toContain("![A photo](https://gui.do/b.webp)");
    expect(md).not.toContain("Show only");
  });

  it("resolves relative links against the page URL", () => {
    const md = convert(
      `<h1>Uses</h1><a href="#use-zed">Zed</a> <a href="?f=eu">EU</a> ` +
        `<a href="/cv/">CV</a> <a href="mailto:x@example.com">Mail</a> ` +
        `<a href="https://zed.dev">zed.dev</a>`,
      "https://gui.do/uses/",
    );
    expect(md).toContain("[Zed](https://gui.do/uses/#use-zed)");
    expect(md).toContain("[EU](https://gui.do/uses/?f=eu)");
    expect(md).toContain("[CV](https://gui.do/cv/)");
    expect(md).toContain("[Mail](mailto:x@example.com)");
    expect(md).toContain("[zed.dev](https://zed.dev)");
  });
});

describe("extractMarkdown line tidying", () => {
  it("leaves no stray single spaces at line edges", () => {
    const md = convert(`<h1>Now</h1>\n<p>\n  Indented source text.\n</p>`);
    expect(md).toContain("\nIndented source text.\n");
  });

  it("trims padding in headings and link text", () => {
    const md = convert(
      `<h1>\n  Hi\n</h1><p><a href="/a/"> Work with me </a> <a href="/b/">View details </a></p>`,
    );
    expect(md.startsWith("# Hi\n")).toBe(true);
    expect(md).toContain("[Work with me](https://gui.do/a/)");
    expect(md).toContain("[View details](https://gui.do/b/)");
  });
});

describe("extractMarkdown structure", () => {
  it("turns definition lists into term: description bullets", () => {
    const md = convert(
      `<h1>Uses</h1><dl><div><dt>Mail</dt><dd><a href="#use-fastmail">Fastmail</a></dd></div>` +
        `<div><dt>2FA</dt><dd>Aegis</dd><dd>YubiKey</dd></div></dl>`,
      "https://gui.do/uses/",
    );
    expect(md).toContain(
      "* **Mail**: [Fastmail](https://gui.do/uses/#use-fastmail)",
    );
    expect(md).toContain("* **2FA**: Aegis, YubiKey");
  });

  it("keeps hidden data-md-only text", () => {
    const md = convert(`<h1>Uses</h1><p hidden data-md-only>Tags: EU</p>`);
    expect(md).toContain("Tags: EU");
  });
});

describe("extractMarkdown spacing", () => {
  it("collapses double spaces inside a line", () => {
    const md = convert(`<h1>Canon</h1><p><span>Bobiverse </span> · Taylor</p>`);
    expect(md).toContain("Bobiverse · Taylor");
  });
});

describe("writeHeadersFile", () => {
  it("replaces a generated block left by an earlier build", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "md-headers-"));
    const logger = { info: () => {} };
    fs.writeFileSync(path.join(dir, "_headers"), "/manual/\n  X-Test: 1\n");
    writeHeadersFile(dir, [{ urlPath: "/cv/", mdAlternate: null }], logger);
    writeHeadersFile(dir, [{ urlPath: "/cv/", mdAlternate: "/cv.md" }], logger);
    const out = fs.readFileSync(path.join(dir, "_headers"), "utf-8");
    expect(out.match(/^\/cv\/$/gm)).toHaveLength(1);
    expect(out).toContain("</cv.md>");
    expect(out.startsWith("/manual/\n  X-Test: 1\n")).toBe(true);
    fs.rmSync(dir, { recursive: true });
  });
});

describe("writeHeadersFile Vary", () => {
  it("sends Vary: Accept only for pages with a Markdown version", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "md-headers-"));
    writeHeadersFile(
      dir,
      [
        { urlPath: "/about/", mdAlternate: "/about.md" },
        { urlPath: "/ama/", mdAlternate: null },
      ],
      { info: () => {} },
    );
    const out = fs.readFileSync(path.join(dir, "_headers"), "utf-8");
    expect(out).toMatch(/^\/about\/\n  Link: [^\n]+\n  Vary: Accept\n/m);
    expect(out).toMatch(/^\/ama\/\n  Link: [^\n]+\n(?!  Vary)/m);
    expect(out).toContain(
      '</llms.txt>; rel="describedby"; type="text/markdown"',
    );
    fs.rmSync(dir, { recursive: true });
  });
});

describe("frontmatter", () => {
  it("takes the title and the article dates from the page", () => {
    const html =
      `<html><head><title>Post "A" | Guido</title>` +
      `<meta property="article:published_time" content="2024-01-01T00:00:00.000Z">` +
      `<meta property="article:modified_time" content="2025-02-02T00:00:00.000Z">` +
      `</head><body></body></html>`;
    const meta = pageFrontmatter(html, "https://gui.do/post/a/");
    expect(meta).toEqual({
      title: 'Post "A" | Guido',
      url: "https://gui.do/post/a/",
      updated: "2025-02-02T00:00:00.000Z",
    });
    expect(withFrontmatter("# A\n", meta)).toBe(
      '---\ntitle: "Post \\"A\\" | Guido"\nurl: "https://gui.do/post/a/"\n' +
        'updated: "2025-02-02T00:00:00.000Z"\n---\n# A\n',
    );
  });

  it("leaves updated out when the page has no date", () => {
    const meta = pageFrontmatter(
      "<html><head><title>CV</title></head></html>",
      "https://gui.do/cv/",
    );
    expect(meta).toEqual({ title: "CV", url: "https://gui.do/cv/" });
    expect(withFrontmatter("x\n", meta)).not.toContain("updated:");
  });
});

describe("inLlmsFull", () => {
  it("keeps the events index and drops event detail pages", () => {
    expect(inLlmsFull("events")).toBe(true);
    expect(inLlmsFull("events/spryker-user-group-2024-05")).toBe(false);
    expect(inLlmsFull("post/a")).toBe(true);
    expect(inLlmsFull(".")).toBe(true);
  });
});

describe("sitemap checks", () => {
  const makeDist = (pages: Record<string, { title: string; md?: boolean }>) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "md-dist-"));
    const locs: string[] = [];
    for (const [p, { title, md }] of Object.entries(pages)) {
      const pageDir = path.join(dir, p);
      fs.mkdirSync(pageDir, { recursive: true });
      fs.writeFileSync(
        path.join(pageDir, "index.html"),
        `<html><head><title>${title}</title></head></html>`,
      );
      if (md) fs.writeFileSync(path.join(pageDir, "index.md"), "# x\n");
      locs.push(`<url><loc>https://gui.do${p}</loc></url>`);
    }
    fs.writeFileSync(
      path.join(dir, "sitemap-0.xml"),
      `<urlset>${locs.join("")}</urlset>`,
    );
    return dir;
  };

  it("reports sitemap URLs without Markdown unless exempt", () => {
    const dir = makeDist({
      "/": { title: "Home", md: true },
      "/awards/": { title: "Awards" },
      "/ama/": { title: "AMA" },
    });
    expect(findMarkdownGaps(dir)).toEqual(["/awards/"]);
    expect("/ama/" in MARKDOWN_EXEMPT_PATHS).toBe(true);
    fs.rmSync(dir, { recursive: true });
  });

  it("reports pages that share a title", () => {
    const dir = makeDist({
      "/a/": { title: "Same" },
      "/b/": { title: "Same" },
      "/c/": { title: "Other" },
    });
    expect([...findDuplicateTitles(dir)]).toEqual([["Same", ["/a/", "/b/"]]]);
    fs.rmSync(dir, { recursive: true });
  });
});

describe("stale generated Link rules", () => {
  const oldRule =
    "/about/\n" +
    '  Link: </sitemap-index.xml>; rel="sitemap", </llms.txt>; rel="alternate"; type="text/plain"\n';
  const handWritten = "/downloads/*\n  X-Robots-Tag: noindex\n";

  it("drops generated Link rules without the marker, keeps hand-written ones", () => {
    const { text, removed } = stripGeneratedLinkRules(
      handWritten + "\n" + oldRule + "\n" + oldRule.replace("/about/", "/cv/"),
    );
    expect(removed).toBe(2);
    expect(text).toContain("/downloads/*");
    expect(text).toContain("X-Robots-Tag: noindex");
    expect(text).not.toContain("Link:");
  });

  it("leaves one fresh Link rule per page after rewriting a polluted file", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "headers-"));
    fs.writeFileSync(path.join(dir, "_headers"), handWritten + "\n" + oldRule);
    const logger = { info: () => {} };
    writeHeadersFile(
      dir,
      [{ urlPath: "/about/", mdAlternate: "/about.md" }],
      logger,
    );
    const out = fs.readFileSync(path.join(dir, "_headers"), "utf-8");
    expect(out.match(/^\/about\/$/gm)).toHaveLength(1);
    expect(out).not.toContain('rel="alternate"; type="text/plain"');
    expect(out).toContain('</llms.txt>; rel="describedby"');
    expect(out).toContain("X-Robots-Tag: noindex");
  });
});
