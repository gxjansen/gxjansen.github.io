// data
import {
  textTranslations,
  dataTranslations,
} from "@config/translationData.json.ts";
import { defaultLocale } from "@config/siteSettings.json";

/**
 * * text translation helper function
 * @param locale: Language to use for translation, one of the locales
 * @returns function you can use to translate strings according to the src/config/translations.json file
 *
 * ## Example
 *
 * ```ts
 * import { useTranslations, getLocaleFromUrl } from "@js/i18nUtils";
 * const currLocale = getLocaleFromUrl(Astro.url);
 * const t = useTranslations(currLocale);
 * t("blog.time"); // translated string for key "blog.time" in the current locale
 * ```
 */
export function useTranslations(locale: keyof typeof textTranslations) {
  return function t(key: keyof (typeof textTranslations)[typeof locale]) {
    return (
      textTranslations[locale][key] || textTranslations[defaultLocale][key]
    );
  };
}

type Locale = keyof typeof dataTranslations;
type DataKey<T extends Locale> = keyof (typeof dataTranslations)[T];
/**
 * * data file translation helper function
 * @param data: key in the data file to translate, like "siteData" or "navData"
 * @param locale: Language to use for translation, one of the locales
 * @returns appropriate data file as specified in src/config/i18nData.json.ts
 *
 * ## Example
 *
 * ```ts
 * import { getLocaleFromUrl } from "@js/i18nUtils";
 * import { getTranslatedData } from "@js/translations";
 * const currLocale = getLocaleFromUrl(Astro.url);
 * const siteData = getTranslatedData("siteData", currLocale);
 * ```
 */
export function getTranslatedData<T extends Locale, K extends DataKey<T>>(
  data: K,
  locale: T,
): (typeof dataTranslations)[T][K] {
  return (
    dataTranslations[locale][data] || dataTranslations[defaultLocale as T][data]
  );
}
