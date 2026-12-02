import {EVENTS} from "../constants/Events";

/**
 * Another dialogue (raid results, Sector Blitz) took the notification dialogue
 * panel, so anything else showing in it must step aside.
 */
export class NotificationDialogueShownEvent extends CustomEvent {

  constructor() {
    super(EVENTS.NOTIFICATION_DIALOGUE_SHOWN);
  }
}
