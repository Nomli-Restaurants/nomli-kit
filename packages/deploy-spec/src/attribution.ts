/** The line every Kit site carries, for a page built without `@nomli/kit`. */
export const ATTRIBUTION_HTML =
  '<a href="https://nomli.co" data-nomli-part="powered-by">Powered by Nomli</a>';

const PART = /data-nomli-part["'`\\]*\s*[:=]\s*\\?["'`]?powered-by\b/;
const LINK = /https:\/\/nomli\.co(?![\w.-])/;

/** True for html or js, minified or not, that holds the line. */
export const hasAttribution = (text: string) => PART.test(text) && LINK.test(text);
