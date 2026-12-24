import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {TaskCmdReconcileEvent} from "../events/TaskCmdReconcileEvent";
import {PLAYER_TYPES} from "../constants/PlayerTypes";


export class StructRefineStatusListener extends AbstractGrassListener {
  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super('STRUCTS_REFINE_STATUS_CHANGE');
    this.gameState = gameState;
  }

  handler(messageData) {
    if (
      messageData.category === 'struct_block_ore_refine_start'
      && this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player
      && messageData.subject === `structs.planet.${this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.planet_id}.${this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id}`
    ) {
      // Marks a daily step being opened or closed. An event carrying a struct
      // instead of a planet is a replay of the retired per-struct attribute.
      if (!messageData.detail.planet_id) {
        return;
      }

      window.dispatchEvent(new TaskCmdReconcileEvent());
    }
  }
}
