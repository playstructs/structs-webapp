import {EVENTS} from "../constants/Events";

/**
 * A defender was assigned to, or removed from, a struct. Both structs have been
 * refreshed when this is dispatched.
 */
export class StructDefenseChangedEvent extends CustomEvent {

  /**
   * @param {string} defenderStructId
   * @param {string} protectedStructId
   * @param {boolean} added true when assigned, false when removed
   */
  constructor(defenderStructId, protectedStructId, added) {
    super(EVENTS.STRUCT_DEFENSE_CHANGED);
    this.defenderStructId = defenderStructId;
    this.protectedStructId = protectedStructId;
    this.added = added;
  }
}
