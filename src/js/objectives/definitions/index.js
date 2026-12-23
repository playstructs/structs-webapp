import {ALPHA_OBJECTIVES} from "./alpha";
import {COMBAT_OBJECTIVES} from "./combat";
import {CONTEXTUAL_OBJECTIVES} from "./contextual";

/**
 * Every Performance Review objective, in evaluation order. Copy lives in
 * js/i18n/en/objectives.js under the objective's id; never rename a shipped id.
 *
 * impliedBy names a ledger fact that shows the player did this long ago: known
 * before the objective is given, it fills the objective in without a word.
 */
export const OBJECTIVES = [
  ...ALPHA_OBJECTIVES,
  ...COMBAT_OBJECTIVES,
  ...CONTEXTUAL_OBJECTIVES,
].map(definition => Object.freeze({
  category: 'performance-review',
  retired: false,
  context: null,
  impliedBy: null,
  titleKey: `${definition.id}.title`,
  descriptionKey: `${definition.id}.description`,
  cheatsheetKey: `${definition.id}.cheatsheet`,
  ...definition,
}));

/** @type {Map<string, object>} */
export const OBJECTIVES_BY_ID = new Map(OBJECTIVES.map(definition => [definition.id, definition]));

export {ARRIVAL, INTRO, OBJECTIVES_MENU_HINT, JOURNAL_INTRO} from "./sequences";
