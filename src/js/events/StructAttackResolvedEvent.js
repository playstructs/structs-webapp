import {EVENTS} from "../constants/Events";

/**
 * An attack was resolved and every struct it touched has been refreshed.
 */
export class StructAttackResolvedEvent extends CustomEvent {

  /**
   * @param {object} detail the struct_attack message detail (attacker, weaponSystem,
   *   eventAttackShotDetail[] with evaded/evadedCause/target health per shot)
   */
  constructor(detail) {
    // detail is read-only on CustomEvent: assigning it after super() throws.
    super(EVENTS.STRUCT_ATTACK_RESOLVED, {detail});
  }
}
