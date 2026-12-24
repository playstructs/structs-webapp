import {EVENTS} from "../constants/Events";
import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {RAID_STATUS} from "../constants/RaidStatus";
import {RaidStatusUtil} from "../util/RaidStatusUtil";
import {MenuPage} from "../framework/MenuPage";
import {PLANET_CARD_TYPES} from "../constants/PlanetCardTypes";
import {TaskStateFactory} from "../factories/TaskStateFactory";
import {TaskCmdKillEvent} from "../events/TaskCmdKillEvent";
import {TaskCmdSpawnEvent} from "../events/TaskCmdSpawnEvent";
import {TaskCmdReconcileEvent} from "../events/TaskCmdReconcileEvent";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {NotificationDialogueSequenceFactory} from "../factories/NotificationDialogueSequenceFactory";
import {NOTIFICATION_DIALOGUE_SEQUENCES} from "../constants/NotificationDialogueSequences";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {ClearTileSelectionEvent} from "../events/ClearTileSelectionEvent";
import {FtlJumpViewModel} from "../view_models/fleet/FtlJumpViewModel";

export class RaidStatusListener extends AbstractGrassListener {
  /**
   * @param {GameState} gameState
   * @param {RaidManager} raidManager
   * @param {MapManager} mapManager
   */
  constructor(
    gameState,
    raidManager,
    mapManager
  ) {
    super('RAID_STATUS');
    this.gameState = gameState;
    this.raidManager = raidManager;
    this.mapManager = mapManager;
    this.raidStatusUtil = new RaidStatusUtil();
    this.notificationDialogueSequenceFactory = new NotificationDialogueSequenceFactory();
  }

  raidInitiated(messageData) {
    if (messageData.detail.status !== RAID_STATUS.INITIATED) {
      return;
    }

    console.log('RAID INITIATED HANDLER');

    // Don't dispatch as we need to wait for the raid enemy info
    this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].setPlanetRaidStatus(messageData.detail.status, false);

    this.raidManager.initRaidEnemy().then(() => {
      console.log('RAID ENEMY INITIATED DONE');

      // Also needs updating as the fleet has moved away
      this.mapManager.configureAlphaBaseMap();
      this.gameState.alphaBaseMap.render();

      this.mapManager.configureRaidMap();
      this.gameState.raidMap.render();

      // The FTL Jump screen lands the player on the planet they are raiding.
      const fromFtlJump = FtlJumpViewModel.isShowing();
      FtlJumpViewModel.finish();

      // Leave the Fleet page behind the map, so the menu opens on it rather than the FTL screen.
      MenuPage.router.goto('Fleet', 'index', {'raidCardType': PLANET_CARD_TYPES.RAID_STARTED});

      if (fromFtlJump) {
        this.gameState.setActiveMapContainerId(MAP_CONTAINER_IDS.RAID);
        this.mapManager.showMap(MAP_CONTAINER_IDS.RAID);
        window.dispatchEvent(new ClearTileSelectionEvent());
        MenuPage.close();
      }
    });
  }

  raidOngoing(messageData) {
    if (messageData.detail.status !== RAID_STATUS.ONGOING) {
      return;
    }

    console.log('RAID ONGOING HANDLER');

    this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].setPlanetRaidStatus(messageData.detail.status);

    window.dispatchEvent(new TaskCmdKillEvent(messageData.detail.fleet_id, messageData.block_height));
  }

  raidShieldVulnerable(messageData) {
    if (messageData.detail.status !== RAID_STATUS.SHIELDS_VULNERABLE) {
      return;
    }

    console.log('RAID SHIELD VULNERABLE HANDLER');

    this.gameState.guildAPI.getPlanetaryShieldInfo(this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.planet_id).then(shieldInfo => {
      this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].setPlanetShieldInfo(shieldInfo, this.gameState.currentBlockHeight);
      this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].setPlanetRaidStatus(messageData.detail.status);

      window.dispatchEvent(new TaskCmdSpawnEvent(new TaskStateFactory().initRaidTask(
        messageData.detail.fleet_id,
        messageData.detail.planet_id,
        this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetShieldInfo.block_start_raid,
        this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetShieldInfo.planetary_shield
      )));
    })
  }


  raidEndActions(messageData) {
    // Player's fleet needs updating as it's been moved back home.
    this.gameState.guildAPI.getFleetByPlayerId(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id).then(playerFleet => {

      this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setFleet(playerFleet);

      window.dispatchEvent(new TaskCmdKillEvent(messageData.detail.fleet_id));

      // Clear the planet raid info
      this.gameState.clearRaidData();

      this.mapManager.configureRaidMap();
      this.gameState.raidMap.render();

      this.mapManager.configureAlphaBaseMap();
      this.gameState.alphaBaseMap.render();

      this.gameState.setActiveMapContainerId(MAP_CONTAINER_IDS.ALPHA_BASE);
      this.mapManager.showMap(MAP_CONTAINER_IDS.ALPHA_BASE);
      MenuPage.router.goto('Fleet', 'index');
      MenuPage.open();

      this.shouldUnregister = () => true;

    });
  }

  raidEnded(messageData) {
    if (!this.raidStatusUtil.hasRaidEnded(messageData.detail.status)) {
      return;
    }

    console.log('RAID HAS ENDED HANDLER');

    // A spectator has no fleet to bring home: the spectator view shows the result instead.
    if (this.gameState.spectatorMode) {
      this.shouldUnregister = () => true;
      window.dispatchEvent(new CustomEvent(EVENTS.SPECTATED_RAID_ENDED, {detail: messageData.detail}));
      return;
    }

    // Ore changed hands, so pick up any refining the seized ore allows, without
    // waiting for the player to close the result.
    window.dispatchEvent(new TaskCmdReconcileEvent());

    const seizedOre = messageData.detail.seized_ore
      ? messageData.detail.seized_ore
      : 0;

    let dialogue = null;
    if (this.raidStatusUtil.isRaidSuccessful(messageData.detail.status)) {
      dialogue = this.notificationDialogueSequenceFactory.make(
        NOTIFICATION_DIALOGUE_SEQUENCES.ATTACKER_VICTORY,
        {alphaOreRecovered: seizedOre}
      );
    } else if (this.raidStatusUtil.isAttackerDefeated(messageData.detail.status)) {
      dialogue = this.notificationDialogueSequenceFactory.make(NOTIFICATION_DIALOGUE_SEQUENCES.DEFEATED_BY_DEFENDER);
    }

    if (dialogue) {
      dialogue.actionOnSequenceEnd = () => {
        this.raidEndActions(messageData);
      }
      dialogue.start();
    } else {
      this.raidEndActions(messageData);
    }
  }

  handler(messageData) {
    if (
      messageData.category === 'raid_status'
      && messageData.subject === `structs.planet.${this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.planet_id}.${this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].id}`
    ) {
      console.log('RAID STATUS LISTENER', messageData);

      this.raidInitiated(messageData);
      this.raidOngoing(messageData);
      this.raidShieldVulnerable(messageData);
      this.raidEnded(messageData);
    }

    /**
     * Handles the special case where the player is raiding a planet
     * and the raid enemy's fleet leaves or arrives during the battle.
     */
    if (
      (messageData.category === 'fleet_depart' || messageData.category === 'fleet_arrive')
      && messageData.subject === `structs.planet.${this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].getPlanetId()}.${this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].id}`
      && this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].isFleetOwner(messageData.detail?.fleet_id)
    ) {
      this.raidManager.refreshRaidFleet().then(() => {
        this.gameState.raidMap.render();
      })
    }
  }
}
