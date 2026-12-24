import {EVENTS} from "../constants/Events";

/**
 * The player's daily extraction or refinement progress was read again.
 */
export class ProductionChangedEvent extends CustomEvent {

  constructor() {
    super(EVENTS.PRODUCTION_CHANGED);
  }
}
