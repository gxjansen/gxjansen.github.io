// data
import { locales, defaultLocale } from "@config/siteSettings.json.ts";

// Type helper for locale checking
type Locale = (typeof locales)[number];

/**
 * Type guard to check if a string is a valid locale
 */
function isValidLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/**
 * * returns the current locale gathered from the URL
 * @param url: current URL
 * @returns current locale as a string
 * use like `const currentLocale = getLocaleFromUrl(Astro.url);`
 *
 * This gives you the same result as `Astro.currentLocale` except:
 * - it never returns "undefined", and instead defaults to the defaultLocale
 * - It is useable in this typescript file and other non-astro files
 */
export function getLocaleFromUrl(url: URL): Locale {
  const [, locale] = url.pathname.split("/");

  if (isValidLocale(locale)) return locale;
  return defaultLocale;
}

/**
 * * removes any instances of the locale from the URL
 * @param slug: string URL to remove locale from
 * @returns string URL with locale removed
 * Useful for content colection subfolders like blog/en/my-post where the slug field will be "en/my-post"
 */
export function removeLocaleFromSlug(slug: string): string {
  // split the URL into parts separated by "/"
  const slugElements = slug.split("/");

  // map over the URL parts and remove any locales
  const newSlugElements = slugElements.filter(
    (element) => !isValidLocale(element),
  );

  // combine the URL parts back into a string
  return newSlugElements.join("/");
}
