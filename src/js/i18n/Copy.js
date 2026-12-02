import enUi from "./en/ui";
import enObjectives from "./en/objectives";
import enSequences from "./en/sequences";

/**
 * Player-facing wording for the Performance Review, ticker and Journal, looked up
 * by key so it can be translated without touching the code that shows it.
 *
 * Only English ships. A new language is a folder beside en/ registered here;
 * keys it lacks fall back to English.
 */
const CATALOGS = {
  en: {...enUi, ...enObjectives, ...enSequences},
};

/**
 * Registers more English strings. Used by catalogues loaded with their feature
 * (objectives, sequences) so this module does not import them all.
 *
 * @param {string} locale
 * @param {Object<string, string>} strings
 */
export function registerCopy(locale, strings) {
  CATALOGS[locale] = {...(CATALOGS[locale] ?? {}), ...strings};
}

/** @return {string} the player's language if a catalogue exists for it, else 'en' */
export function locale() {
  const language = (globalThis.navigator?.language ?? 'en').slice(0, 2).toLowerCase();
  return CATALOGS[language] ? language : 'en';
}

/**
 * @param {string} key
 * @return {string} raw copy with RichText markup; render it with RichText
 */
export function t(key) {
  const text = CATALOGS[locale()]?.[key] ?? CATALOGS.en[key];
  if (text === undefined) {
    throw new Error(`Missing copy: ${key}`);
  }
  return text;
}

/** Keys whose copy is still being written (plan TODO-1); they are empty, and their lines are skipped. */
export const PENDING_COPY = ['seq.veteran-intro.1', 'seq.veteran-intro.2'];

/**
 * @param {string} key
 * @return {boolean}
 */
export function hasCopy(key) {
  return CATALOGS[locale()]?.[key] !== undefined || CATALOGS.en[key] !== undefined;
}
