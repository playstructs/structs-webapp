import {EVENTS} from "../constants/Events";

/**
 * A struct moved and its new position has been read back.
 */
export class StructMovedEvent extends CustomEvent {

  /**
   * @param {Struct} struct the struct as refreshed after the move
   * @param {?string} previousAmbit its operating ambit before the move
   */
  constructor(struct, previousAmbit) {
    super(EVENTS.STRUCT_MOVED);
    this.struct = struct;
    this.previousAmbit = previousAmbit;
  }
}
