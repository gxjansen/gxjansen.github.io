/**
 * Netlify-Vary values for on-demand pages cached on Netlify's CDN.
 *
 * Function responses are cached per full URL, query string included, so
 * `/bookshelf/?x=1`, `?x=2`, ... each miss the cache and re-run the function
 * (and its upstream fetches). `Netlify-Vary: query=<keys>` limits the cache
 * key to the listed parameters; every other parameter shares the plain URL's
 * cache entry. https://docs.netlify.com/build/caching/caching-overview/
 */

/** /music: only the ?p= period switch changes the page. */
export const VARY_MUSIC = "query=p";

/**
 * Pages that read no query parameters. Netlify has no "ignore all" value, so
 * this names one key nothing uses; all other query strings then share the
 * plain URL's cache entry.
 */
export const VARY_NO_QUERY = "query=_vary";
