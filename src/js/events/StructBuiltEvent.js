import {EVENTS} from "../constants/Events";

/**
 * A struct finished building (its BUILT flag was set). Dispatched by both
 * struct listeners, so it also covers the player's fleet on a raided planet;
 * check struct.owner rather than which listener sent it.
 */
export class StructBuiltEvent extends CustomEvent {

  /**
   * @param {Struct} struct the struct as refreshed after the build
   */
  constructor(struct) {
    super(EVENTS.STRUCT_BUILT);
    this.struct = struct;
  }
}
