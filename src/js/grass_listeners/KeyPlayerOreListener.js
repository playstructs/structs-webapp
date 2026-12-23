import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {RaidStatusUtil} from "../util/RaidStatusUtil";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {TaskCmdReconcileEvent} from "../events/TaskCmdReconcileEvent";

export class KeyPlayerOreListener extends AbstractGrassListener {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {string} playerType
   */
  constructor(gameState, guildAPI, playerType) {
    super(`${playerType}_ORE`);
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.playerType = playerType;
    this.raidStatusUtil = new RaidStatusUtil();
  }

  handler(messageData) {
    if (
      messageData.category === 'ore'
      && messageData.subject === `structs.grid.player.${this.gameState.keyPlayers[this.playerType].id}.${this.gameState.keyPlayers[this.playerType].id}`
    ) {
      const keyPlayer = this.gameState.keyPlayers[this.playerType];
      const oreBefore = parseInt(keyPlayer.player?.ore ?? 0);

      keyPlayer.setOre(messageData.value);

      // Refining needs stored ore both to start and to submit, so losing the
      // last of it or getting some back changes what the refinery can do.
      if (
        this.playerType === PLAYER_TYPES.PLAYER
        && (oreBefore === 0) !== !(keyPlayer.player?.ore > 0)
      ) {
        window.dispatchEvent(new TaskCmdReconcileEvent());
      }

      // Update undiscovered ore count too
      if (this.gameState.keyPlayers[this.playerType].planetUsedForMap) {
        this.guildAPI.getPlanet(this.gameState.keyPlayers[this.playerType].getPlanetId()).then(planet => {
          this.gameState.keyPlayers[this.playerType].setPlanet(planet);
        });
      }
    }

    if (
      this.gameState.keyPlayers[this.playerType].isRaidDependent()
      && messageData.category === 'raid_status'
      && messageData.subject === `structs.planet.${this.gameState.getPlanetRaidInfoForKeyPlayer(this.playerType).planet_id}.${this.gameState.keyPlayers[this.playerType].id}`
      && this.raidStatusUtil.hasRaidEnded(messageData.detail.status)
    ) {
      this.shouldUnregister = () => true;
    }
  }
}
