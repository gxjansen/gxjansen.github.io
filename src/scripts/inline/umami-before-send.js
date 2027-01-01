// Umami beforeSend hook (data-before-send="umamiBeforeSend").
// Drops events from automated browsers. Reads only flags the browser already
// exposes; nothing is stored or sent, so it adds no fingerprinting.
(function () {
  var automated =
    navigator.webdriver === true ||
    /HeadlessChrome|Lighthouse|PhantomJS|Puppeteer|Playwright/i.test(
      navigator.userAgent,
    );

  // The AMA admin link carries a secret token in its query string; keep it
  // out of the stats (page URL and, after navigating on, the referrer).
  var scrub = function (url) {
    return typeof url === "string" && url.indexOf("/ama/q/") !== -1
      ? url.split("?")[0]
      : url;
  };

  window.umamiBeforeSend = function (type, payload) {
    if (automated) return false;
    if (payload) {
      payload.url = scrub(payload.url);
      payload.referrer = scrub(payload.referrer);
    }
    return payload;
  };
})();
