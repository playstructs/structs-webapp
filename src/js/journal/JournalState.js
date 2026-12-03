import {JOURNAL_ENTRIES, JOURNAL_SECTIONS, JOURNAL_UNLOCK} from "./JournalManifest";
import {FEATURE_FLAGS} from "../constants/FeatureFlags";

/**
 * What the player can see in the Journal, read from the Performance Review
 * state document (state.j[id] = {u: unlocked at, r: read at}).
 */
export class JournalState {

  /**
   * How the entry unlocks for this build. With objectives off (FEATURE_FLAGS.OBJECTIVES)
   * nothing hands out objective rewards, so an entry only a reward unlocks is open from
   * the start; one unlocked by building its struct keeps that rule.
   *
   * @param {object} entry a JOURNAL_ENTRIES value
   * @param {boolean} [objectivesEnabled]
   * @return {string} a JOURNAL_UNLOCK value
   */
  static unlockRule(entry, objectivesEnabled = FEATURE_FLAGS.OBJECTIVES) {
    const byBuild = !!entry.structType && entry.unlockOnBuild !== false;
    return entry.unlock === JOURNAL_UNLOCK.LOCKED && !objectivesEnabled && !byBuild
      ? JOURNAL_UNLOCK.START
      : entry.unlock;
  }

  /**
   * @param {object} entry a JOURNAL_ENTRIES value
   * @param {object} state
   * @param {boolean} [objectivesEnabled]
   * @return {boolean}
   */
  static isUnlocked(entry, state, objectivesEnabled = FEATURE_FLAGS.OBJECTIVES) {
    return JournalState.unlockRule(entry, objectivesEnabled) === JOURNAL_UNLOCK.START || !!state?.j?.[entry.id]?.u;
  }

  /**
   * Entries open from the start count as read, so a new player's Journal does
   * not open on a wall of [NEW] markers.
   *
   * @param {object} entry
   * @param {object} state
   * @param {boolean} [objectivesEnabled]
   * @return {boolean}
   */
  static isUnread(entry, state, objectivesEnabled = FEATURE_FLAGS.OBJECTIVES) {
    return JournalState.unlockRule(entry, objectivesEnabled) !== JOURNAL_UNLOCK.START
      && JournalState.isUnlocked(entry, state, objectivesEnabled)
      && !state?.j?.[entry.id]?.r;
  }

  /**
   * @param {string} list a JOURNAL_LISTS value
   * @param {object} state
   * @return {{id: string, titleKey: string, entries: object[]}[]} sections with
   *   at least one unlocked entry, holding only unlocked entries
   */
  static visibleSections(list, state) {
    return JOURNAL_SECTIONS
      .filter(section => section.list === list)
      .map(section => ({
        id: section.id,
        titleKey: section.titleKey,
        entries: section.entries
          .map(entry => JOURNAL_ENTRIES.get(entry.id))
          .filter(entry => JournalState.isUnlocked(entry, state)),
      }))
      .filter(section => section.entries.length > 0);
  }

  /**
   * @param {string} list
   * @param {object} state
   * @return {number}
   */
  static unreadCount(list, state) {
    return [...JOURNAL_ENTRIES.values()]
      .filter(entry => entry.list === list && JournalState.isUnread(entry, state))
      .length;
  }

  /**
   * @param {string} id
   * @param {object} state
   * @return {boolean} whether the entry exists and the player may open it
   */
  static canOpen(id, state) {
    const entry = JOURNAL_ENTRIES.get(id);
    return !!entry && JournalState.isUnlocked(entry, state);
  }
}
