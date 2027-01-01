/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

/** True on Netlify builds; routes remote images through the Netlify Image
 *  CDN (src/lib/imageCdn.ts). Defined in astro.config.mjs `vite.define`. */
declare const __NETLIFY_IMAGE_CDN__: boolean | undefined;
