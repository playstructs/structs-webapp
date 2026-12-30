import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {NOTIFICATION_DIALOGUE_SEQUENCES} from "../constants/NotificationDialogueSequences";
import {OBJECTIVE_FACTS, ObjectiveFactListener} from "./ObjectiveFactListener";

/**
 * Reports each finished extraction or refinement of the logged-in player, from
 * the ledger row that credits the ore or Alpha Matter. The daily steps before
 * the last one leave no such row.
 */
export class ProductionCompleteListener extends AbstractGrassListener {

  /**
   * @param {GameState} gameState
   * @param {function(string, object): void} onComplete called with a
   *   NOTIFICATION_DIALOGUE_SEQUENCES value and the params its sequence takes
   */
  constructor(gameState, onComplete) {
    super('PRODUCTION_COMPLETE');
    this.gameState = gameState;
    this.onComplete = onComplete;
  }

  handler(messageData) {
    const playerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
    if (
      !playerId
      || messageData.player_id !== playerId
      || !messageData.subject.startsWith('structs.inventory.')
    ) {
      return;
    }

    // The row's amount is in whole units; amount_p is the one in ualpha.
    switch (ObjectiveFactListener.factFor(messageData)) {
      case OBJECTIVE_FACTS.MINED:
        this.onComplete(NOTIFICATION_DIALOGUE_SEQUENCES.EXTRACTION_COMPLETE, {alphaOreGained: messageData.amount});
        break;
      case OBJECTIVE_FACTS.REFINED:
        this.onComplete(NOTIFICATION_DIALOGUE_SEQUENCES.REFINEMENT_COMPLETE, {alphaMatterGained: messageData.amount});
        break;
    }
  }
}
