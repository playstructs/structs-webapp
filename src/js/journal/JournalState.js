import {JOURNAL_ENTRIES, JOURNAL_SECTIONS, JOURNAL_UNLOCK} from "./JournalManifest";

/**
 * What the player can see in the Journal, read from the Performance Review
 * state document (state.j[id] = {u: unlocked at, r: read at}).
 */
export class JournalState {

  /**
   * @param {object} entry a JOURNAL_ENTRIES value
   * @param {object} state
   * @return {boolean}
   */
  static isUnlocked(entry, state) {
    return entry.unlock === JOURNAL_UNLOCK.START || !!state?.j?.[entry.id]?.u;
  }

  /**
   * Entries open from the start count as read, so a new player's Journal does
   * not open on a wall of [NEW] markers.
   *
   * @param {object} entry
   * @param {object} state
   * @return {boolean}
   */
  static isUnread(entry, state) {
    return entry.unlock !== JOURNAL_UNLOCK.START
      && JournalState.isUnlocked(entry, state)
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
