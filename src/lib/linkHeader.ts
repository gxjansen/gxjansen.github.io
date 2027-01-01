// HTTP Link header (agent resource discovery, issue #190). Static pages get it
// through the dist/_headers file written by src/integrations/markdown-endpoints.ts;
// on-demand pages set it on their own response.

/**
 * Site-wide resources advertised on every static page (the Link line lives
 * here, not in netlify.toml; see src/integrations/markdown-endpoints.ts for
 * why). Each entry is one RFC 8288 link-value. llms.txt is a Markdown file
 * that describes the site, hence `describedby` with `text/markdown`; BaseHead
 * sends the same link as a `<link>` element.
 */
export const SITE_LINK_RESOURCES = [
  '</sitemap-index.xml>; rel="sitemap"',
  '</llms.txt>; rel="describedby"; type="text/markdown"',
];

/**
 * Builds the comma-joined `Link` header value for a page. When the page has a
 * markdown source endpoint, its `.md` alternate is appended. Comma-joining
 * multiple link-values in one header line is valid per RFC 9110/8288.
 */
export function buildLinkValue(mdAlternate: string | null): string {
  const values = [...SITE_LINK_RESOURCES];
  if (mdAlternate) {
    values.push(`<${mdAlternate}>; rel="alternate"; type="text/markdown"`);
  }
  return values.join(", ");
}
