import {EVENTS} from "../constants/Events";

/**
 * A built struct was destroyed. Cancelled builds do not dispatch this.
 */
export class StructDestroyedEvent extends CustomEvent {

  /**
   * @param {string} structId
   * @param {?string} owner owner id, read before the struct was refreshed
   * @param {boolean} wasCommandShip
   */
  constructor(structId, owner, wasCommandShip) {
    super(EVENTS.STRUCT_DESTROYED);
    this.structId = structId;
    this.owner = owner;
    this.wasCommandShip = wasCommandShip;
  }
}
