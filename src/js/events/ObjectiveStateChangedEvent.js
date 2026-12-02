import {EVENTS} from "../constants/Events";

/**
 * Performance Review objectives were given, completed or dismissed, so the
 * objectives panel and the Journal should re-read the state.
 */
export class ObjectiveStateChangedEvent extends CustomEvent {

  constructor() {
    super(EVENTS.OBJECTIVE_STATE_CHANGED);
  }
}
