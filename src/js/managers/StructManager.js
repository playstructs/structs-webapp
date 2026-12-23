import {SETTING} from "../constants/SettingConstants";
import {Struct} from "../models/Struct";
import {StructType} from "../models/StructType";
import {MAP_TILE_TYPES} from "../constants/MapConstants";
import {TaskCmdKillEvent} from "../events/TaskCmdKillEvent";
import {ClearStructTileEvent} from "../events/ClearStructTileEvent";
import {UpdateTileStructIdEvent} from "../events/UpdateTileStructIdEvent";
import {HUDViewModel} from "../view_models/HUDViewModel";
import {RefreshActionBarEvent} from "../events/RefreshActionBarEvent";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {STRUCT_ACTIONS, STRUCT_STATUS_FLAGS} from "../constants/StructConstants";
import {RefreshActionBarIfSelectedEvent} from "../events/RefreshActionBarIfSelectedEvent";
import {RenderStructEvent} from "../events/RenderStructEvent";
import {RenderStructHUDEvent} from "../events/RenderStructHUDEvent";
import {ShowStructStillEvent} from "../events/ShowStructStillEvent";
import {TrackDestroyedStructEvent} from "../events/TrackDestroyedStructEvent";
import {Fleet} from "../models/Fleet";
import {AnimationEventFactory} from "../factories/AnimationEventFactory";
import {ClearAttackTargetsEvent} from "../events/ClearAttackTargetsEvent";
import {ClearDefendTargetsEvent} from "../events/ClearDefendTargetsEvent";
import {ClearMoveTargetsEvent} from "../events/ClearMoveTargetsEvent";

export class StructManager {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {SigningClientManager} signingClientManager
   */
  constructor(
    gameState,
    guildAPI,
    signingClientManager
  ) {
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.signingClientManager = signingClientManager;
    this.animationEventFactory = new AnimationEventFactory();

    // Answers can arrive out of order. Reads are numbered as they are sent, and
    // the newest one used for a struct outlives it, so that an older answer
    // can't bring back a struct that has since gone. What the chain reports about
    // a struct between reads counts as one too.
    this.lastRead = 0;
    /** @type {Map<string, number>} */
    this.newestReads = new Map();
  }

  /**
   * @param {string} structId
   * @param {number} read
   * @param {Struct|null} answer
   * @return {boolean} whether the answer is older than what is already known
   */
  isOutdatedRead(structId, read, answer) {
    return read < (this.newestReads.get(structId) ?? 0)
      // Nothing comes back from being destroyed.
      || (!!answer && !answer.isDestroyed() && !!this.getStructById(structId)?.isDestroyed());
  }

  /**
   * Reads all of a player's structs, for setStructs() to put in place.
   *
   * @param {string} playerId
   * @return {Promise<{playerId: string, read: number, structs: Struct[]}>}
   */
  async readStructs(playerId) {
    const read = ++this.lastRead;
    return {playerId, read, structs: await this.guildAPI.getStructsByPlayerId(playerId)};
  }

  /**
   * Replaces a key player's structs with the ones read, keeping whatever was
   * learned about any of them since the read was sent. That can be long after it
   * was answered, as it usually waits for other reads too.
   *
   * @param {string} playerType
   * @param {{playerId: string, read: number, structs: Struct[]}} answer from readStructs()
   * @param {function(Struct): boolean} isWanted
   */
  setStructs(playerType, {playerId, read, structs}, isWanted = () => true) {
    const keyPlayer = this.gameState.keyPlayers[playerType];
    const current = new Map();

    for (const struct of Object.values(keyPlayer.structs)) {
      if (struct.owner === playerId && read < (this.newestReads.get(struct.id) ?? 0)) {
        current.set(struct.id, struct);
      }
    }
    for (const struct of structs) {
      if (!this.isOutdatedRead(struct.id, read, struct)) {
        this.newestReads.set(struct.id, read);
        current.set(struct.id, struct);
      } else if (this.getStructById(struct.id)) {
        current.set(struct.id, this.getStructById(struct.id));
      }
    }

    keyPlayer.setStructs([...current.values()].filter(isWanted));
  }

  /**
   * Records a destruction as soon as the chain reports it. The struct is out of
   * action at once, and its slot is freed on time whatever becomes of the reads
   * around it.
   *
   * @param {string} structId
   * @param {number} block when it was destroyed
   * @return {Struct|null} the struct, if it is known
   */
  markDestroyed(structId, block) {
    this.newestReads.set(structId, ++this.lastRead);
    const struct = this.getStructById(structId);
    if (struct) {
      struct.addStatusFlag(STRUCT_STATUS_FLAGS.DESTROYED);
      struct.destroyed_block = block;
      const playerType = Object.values(PLAYER_TYPES).find(type => this.gameState.keyPlayers[type].structs[structId]);
      if (playerType) {
        window.dispatchEvent(new TrackDestroyedStructEvent(playerType, structId));
      }
    }
    return struct;
  }

  /**
   * Drops a struct that is gone, for good: no read already sent can return it.
   *
   * @param {string} structId
   */
  forgetStruct(structId) {
    this.newestReads.set(structId, ++this.lastRead);
    this.gameState.removeStruct(structId);
  }

  /**
   * @param {Struct} struct
   * @return {boolean}
   */
  isCommandStruct(struct) {
    const structType = this.gameState.structTypes.getStructTypeById(struct.type);
    return !!structType?.is_command;
  }

  /**
   * @param {Struct} struct
   * @param {string} planetId
   * @param {Fleet} fleet
   * @return {boolean}
   */
  isStructOnPlanet(struct, planetId, fleet = null) {
    return (struct.location_type === 'planet' && struct.location_id === planetId)
      || (struct.location_type === 'fleet' && fleet?.location_id === planetId);
  }

  /**
   * @param {string|null} planetId
   * @return {boolean}
   */
  isPlanetRaided(planetId) {
    if (!planetId) {
      return false;
    }
    return Object.values(this.gameState.keyPlayers).some(keyPlayer =>
      keyPlayer.planetRaidInfo.planet_id === planetId
      && keyPlayer.planetRaidInfo.isRaidActive()
    );
  }

  /**
   * The chain refuses mining and refining while a raider is on the planet, so
   * a standing extractor or refinery there sits idle until the raid ends.
   *
   * @param {Struct} struct
   * @return {boolean}
   */
  isOreWorkHaltedByRaid(struct) {
    if (!struct || struct.isDestroyed() || !struct.isBuilt() || struct.location_type !== 'planet') {
      return false;
    }

    return this.isOreRig(struct) && this.isPlanetRaided(struct.location_id);
  }

  /**
   * @param {Struct} struct
   * @return {boolean} whether it extracts or refines ore
   */
  isOreRig(struct) {
    const structType = this.gameState.structTypes.getStructTypeById(struct.type);
    return !!structType && (structType.hasPlanetaryMining() || structType.hasPlanetaryRefinery());
  }

  /**
   * Extractors and refineries go offline at the Daily Reset without an event,
   * so the other players' on the maps are read again. ProductionManager sees to
   * the player's own.
   */
  refreshOthersOreRigs() {
    for (const [playerType, keyPlayer] of Object.entries(this.gameState.keyPlayers)) {
      if (playerType === PLAYER_TYPES.PLAYER || !keyPlayer.planetMapType) continue;
      for (const struct of Object.values(keyPlayer.structs ?? {})) {
        if (struct.isOnline() && this.isOreRig(struct)) {
          this.refreshStruct(struct.id, keyPlayer.planetMapType, false, false)
            .catch(error => console.debug('[StructManager] struct unavailable after the Daily Reset:', error));
        }
      }
    }
  }

  /**
   * Whether the struct is a planetary struct left behind on a planet its owner
   * has since moved away from.
   *
   * @param {Struct} struct
   * @return {boolean}
   */
  isAbandonedPlanetaryStruct(struct) {
    if (struct.location_type !== 'planet') {
      return false;
    }

    const owner = Object.values(this.gameState.keyPlayers).find(keyPlayer => keyPlayer.id === struct.owner);
    const ownerPlanetId = owner?.player?.planet_id;

    return !!ownerPlanetId && struct.location_id !== ownerPlanetId;
  }

  /**
   * Whether the chain has already removed a destroyed struct and freed its slot,
   * which it does at the start of the block STRUCT_SWEEP_DELAY blocks later. A
   * replacement can be built in that same block.
   *
   * @param {Struct} struct
   * @return {boolean}
   */
  isSwept(struct) {
    // The block is not known until the struct is read again after the event.
    return struct.isDestroyed()
      && struct.destroyed_block !== null
      && struct.destroyed_block + this.gameState.settings.get(SETTING.STRUCT_SWEEP_DELAY) <= this.gameState.currentBlockHeight;
  }

  /**
   * Get a struct by its owner, and it's position on planet or in fleet. A wreck
   * is only returned while nothing has replaced it.
   *
   * @param {string} playerId - The id of the struct owner
   * @param {string} locationType - "fleet" or "planet"
   * @param {string} locationId - Fleet ID or Planet ID
   * @param {string} mapPlanetId - the planet to look for the struct on
   * @param {string} ambit - "space", "air", "land", "water"
   * @param {number} slot - Slot number
   * @param {boolean} isCommandSlot - Whether the slot is a command slot or just a planetary or fleet slot
   * @param {Fleet} fleet - The fleet belonging to the player, required for fleet structs
   * @return {Struct|null}
   */
  getStructByPositionAndPlayerId(
    playerId,
    locationType,
    locationId,
    mapPlanetId,
    ambit,
    slot,
    isCommandSlot,
    fleet
  ) {

    /**
     * @type {Struct[]}
     */
    const allStructs = [
      ...Object.values(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs),
      ...Object.values(this.gameState.keyPlayers[PLAYER_TYPES.PLANET_RAIDER].structs),
      ...Object.values(this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].structs),
      ...Object.values(this.gameState.previewDefenderStructs),
      ...Object.values(this.gameState.previewAttackerStructs)
    ];

    const structsAtPosition = allStructs.filter(struct =>
      struct.owner === playerId
      && struct.location_type === locationType
      && struct.location_id === locationId
      && struct.operating_ambit.toLowerCase() === ambit.toLowerCase()
      && `${struct.slot}` === `${slot}`
      && this.isCommandStruct(struct) === isCommandSlot
      && this.isStructOnPlanet(struct, mapPlanetId, fleet)
    );

    return structsAtPosition.find(struct => !struct.isDestroyed()) ?? structsAtPosition[0] ?? null;
  }

  /**
   * Get a struct id by its owner, and it's position on planet or in fleet
   * @param {string} playerId - The id of the struct owner
   * @param {string} locationType - "fleet" or "planet"
   * @param {string} locationId - Fleet ID or Planet ID
   * @param {string} mapPlanetId - the planet to look for the struct on
   * @param {string} ambit - "space", "air", "land", "water"
   * @param {string|number} slot - Slot number
   * @param {boolean} isCommandSlot - Whether the slot is a command slot or just a planetary or fleet slot
   * @param {Fleet} fleet - The fleet belonging to the player, required for fleet structs
   * @return {string}
   */
  getStructIdByPositionAndPlayerId(
    playerId,
    locationType,
    locationId,
    mapPlanetId,
    ambit,
    slot,
    isCommandSlot,
    fleet
  ) {
    if (slot === "") {
      return "";
    }

    const struct = this.getStructByPositionAndPlayerId(playerId, locationType, locationId, mapPlanetId, ambit, parseInt(slot), isCommandSlot, fleet);
    return struct ? struct.id : '';
  }

  /**
   * @param {StructType} structType
   * @return {string}
   */
  getDeploymentBlockerBuildLimitReached(structType) {
    if (structType.build_limit > 0) {
      const structTypeCount = Object.values(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs).filter(struct =>
        // The chain takes a wreck off the count at once, though it keeps its slot.
        struct.type === structType.id && !struct.isDestroyed()
      ).length;

      if (structTypeCount >= structType.build_limit) {
        return 'Already deployed';
      }
    }

    return '';
  }

  /**
   * @param {StructType} structType
   * @return {string}
   */
  getDeploymentBlockerInsufficientCharge(structType) {
    const playerCharge = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].getCharge(this.gameState.currentBlockHeight);
    return this.gameState.chargeCalculator.isChargeLevelSufficient(playerCharge, structType.build_charge)
      ? ''
      : 'Insufficient battery';
  }

  /**
   * @return {number}
   */
  getEnergySupply() {
    let totalLoad = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.load + this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.structs_load;
    let totalCapacity = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.capacity + this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.connection_capacity;

    return totalCapacity - totalLoad;
  }

  /**
   * @param {StructType} structType
   * @return {boolean} whether a built struct of this type could be turned on
   */
  hasEnergyToActivate(structType) {
    return this.getEnergySupply() >= structType.passive_draw;
  }

  /**
   * @param {StructType} structType
   * @return {string}
   */
  getDeploymentBlockerInsufficientEnergySupply(structType) {
    const energySupply = this.getEnergySupply();
    return (energySupply < structType.build_draw || energySupply < structType.passive_draw)
      ? 'Insufficient energy supply'
      : '';
  }

  /**
   * @param {StructType} structType
   * @return {string}
   */
  getDeploymentBlockerNoCommandShip(structType) {
    if (structType.is_command) {
      return '';
    }

    return !this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].isCommandStructAlive()
      ? 'Requires command ship'
      : '';
  }

  /**
   * @param {StructType} structType
   * @return {string|string}
   */
  getDeploymentBlockerCommandShipAway(structType) {
    if (structType.is_command) {
      return '';
    }

    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].fleet.status === 'away'
      ? 'Command ship is away'
      : '';
  }

  /**
   * Checks if the logged in player is eligible to deploy the select struct type and returns any blockers.
   *
   * @param {StructType} structType
   * @return {string}
   */
  getDeploymentBlocker(structType) {
    return this.getDeploymentBlockerNoCommandShip(structType)
      || this.getDeploymentBlockerBuildLimitReached(structType)
      || this.getDeploymentBlockerInsufficientEnergySupply(structType)
      || this.getDeploymentBlockerInsufficientCharge(structType)
      || this.getDeploymentBlockerCommandShipAway(structType);
  }

  /**
   * Gets a struct by ID from all available struct objects. O(1) lookup.
   *
   * @param {string} structId
   * @return {Struct|null}
   */
  getStructById(structId) {
    if (!structId) {
      return null;
    }

    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs[structId]
      || this.gameState.keyPlayers[PLAYER_TYPES.PLANET_RAIDER].structs[structId]
      || this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].structs[structId]
      || this.gameState.previewDefenderStructs[structId]
      || this.gameState.previewAttackerStructs[structId]
      || null;
  }

  /**
   * Determine tile type from struct location and type
   * @param {Struct} struct
   * @return {string|null}
   */
  getTileTypeFromStruct(struct) {
    if (struct.location_type === 'planet') {
      return MAP_TILE_TYPES.PLANETARY_SLOT;
    }
    if (struct.location_type === 'fleet') {
      return this.isCommandStruct(struct)
        ? MAP_TILE_TYPES.COMMAND
        : MAP_TILE_TYPES.FLEET;
    }
    return null;
  }

  /**
   * Requests cancellation of a struct build.
   *
   * @param {Struct} struct
   */
  cancelStructBuild(struct) {
    if (struct.isDestroyed()) {
      return;
    }

    this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.BUILD_CANCEL);
    return this.gameState.actionBarLock.run(() =>
      this.signingClientManager.queueMsgStructBuildCancel(struct.id)
    );
  }

  /**
   * Forgets a struct the chain no longer has, and empties its tile.
   *
   * @param {Struct} struct
   * @param {string|null} mapId
   */
  removeStructFromMap(struct, mapId) {
    const tileType = this.getTileTypeFromStruct(struct);

    // Kill the build task worker
    window.dispatchEvent(new TaskCmdKillEvent(struct.id));

    this.forgetStruct(struct.id);

    if (tileType) {
      this.gameState.removePendingBuild(tileType, struct.operating_ambit.toUpperCase(), struct.slot, struct.owner);
    }

    this.clearStructTile(struct, mapId);
  }

  /**
   * Empties the tile of a struct that is gone, unless another already has it.
   *
   * @param {Struct} struct
   * @param {string|null} mapId
   */
  clearStructTile(struct, mapId) {
    const tileType = this.getTileTypeFromStruct(struct);
    const ambit = struct.operating_ambit.toUpperCase();
    const slot = struct.slot;
    const playerId = struct.owner;

    // Clear the struct layer tile
    window.dispatchEvent(new ClearStructTileEvent(
      mapId,
      tileType,
      ambit,
      slot,
      playerId,
      struct.id
    ));

    // Clear the tile selection's data-struct-id
    window.dispatchEvent(new UpdateTileStructIdEvent(
      mapId,
      tileType,
      ambit,
      slot,
      playerId,
      '',  // Empty string to clear the struct ID
      struct.id
    ));

    if (
      HUDViewModel.currentSelectedTile
      && HUDViewModel.currentSelectedTile.structId === struct.id
    ) {
      HUDViewModel.currentSelectedTile.structId = null;
    }
  }

  /**
   * Finalizes a build cancel once the chain confirms it. The work ends there and
   * then, but the chain holds the slot for as long as it does for a wreck, so
   * DestroyedStructManager empties the tile once another build can go there.
   *
   * @param {string} structId
   * @param {string} mapType
   * @param {number} block when it was cancelled
   */
  finalizeBuildCancel(structId, mapType, block) {
    const struct = this.markDestroyed(structId, block);
    let isOwnStruct = true;

    window.dispatchEvent(new TaskCmdKillEvent(structId));

    if (struct) {
      isOwnStruct = struct.owner === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
      this.gameState.removePendingBuild(
        this.getTileTypeFromStruct(struct),
        struct.operating_ambit.toUpperCase(),
        struct.slot,
        struct.owner
      );
      window.dispatchEvent(new RenderStructHUDEvent(this.gameState[mapType]?.mapId ?? null, struct));
    } else {
      // Cancelled before it was ever read, and still in its slot.
      this.refreshStruct(structId, mapType, true);
    }

    // Release the lock only for the player's own pending cancel; clearing
    // refreshes the action bar, which has nothing left to cancel.
    if (
      isOwnStruct
      && this.gameState.actionBarLock.getCurrentAction() === STRUCT_ACTIONS.BUILD_CANCEL
      && this.gameState.actionBarLock.isLocked()
    ) {
      this.gameState.actionBarLock.clear();
    } else {
      window.dispatchEvent(new RefreshActionBarEvent());
    }
  }

  /**
   * @param {String} playerType
   * @return {Object<string, Struct>}
   */
  getStructsByPlayerType(playerType) {
    switch (playerType) {
      case PLAYER_TYPES.PLAYER:
        return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs;
      case PLAYER_TYPES.PLANET_RAIDER:
        return this.gameState.keyPlayers[PLAYER_TYPES.PLANET_RAIDER].structs;
      case PLAYER_TYPES.RAID_ENEMY:
        return this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].structs;
      default:
        throw new Error(`No such player type ${playerType}`);
    }
  }

  /**
   * @param {string} playerType
   * @return {string}
   */
  getStructCountByPlayerType(playerType) {
    const structs = this.getStructsByPlayerType(playerType);
    const isFleetAway = this.gameState.keyPlayers[playerType]?.fleet?.status === 'away';
    let planetaryStructCount = 0;
    let fleetStructCount = 0;
    for (const struct of Object.values(structs)) {
      if (struct.location_type === 'planet') {
        planetaryStructCount++;
      } else if (struct.location_type === 'fleet' && !isFleetAway) {
        fleetStructCount++;
      }
    }
    return `${fleetStructCount}+${planetaryStructCount}`;
  }

  /**
   * @param {string} structId
   * @param {string} mapType
   * @param {boolean} removePendingBuild
   * @param {boolean} renderStruct
   * @param {AnimationEvent} animationToAutoplay
   * @return {Promise<Struct|null>}
   */
  async refreshStruct(
    structId,
    mapType,
    removePendingBuild = false,
    renderStruct = true,
    animationToAutoplay = null
  ) {
    const oldStruct = this.getStructById(structId);
    const wasOnline = oldStruct ? oldStruct.isOnline() : null;

    const read = ++this.lastRead;
    let struct = await this.guildAPI.getStruct(structId);

    if (this.isOutdatedRead(structId, read, struct)) {
      // Carry on with what a later read found, since the pending build and the
      // drawing below belong to this call. A wreck keeps its running animations.
      struct = this.getStructById(structId);
      renderStruct = renderStruct && !struct?.isDestroyed();
    } else {
      this.newestReads.set(structId, read);
    }

    // A slow answer can still hold a wreck that has been swept since.
    if (!struct || this.isSwept(struct)) {
      // Either swept or, for a ship sold to a Fleet Depot, gone at once.
      const known = this.getStructById(structId);
      if (known) {
        if (this.isAbandonedPlanetaryStruct(known)) {
          this.forgetStruct(structId);
        } else {
          this.removeStructFromMap(known, this.gameState[mapType]?.mapId ?? null);
        }
        window.dispatchEvent(new RefreshActionBarEvent());
      }
      return null;
    }

    // Departing a planet abandons its planetary structs, and their status
    // changes can still be arriving after the owner has reached a new planet.
    if (this.isAbandonedPlanetaryStruct(struct)) {
      this.forgetStruct(struct.id);
      return null;
    }

    this.gameState.setStruct(struct);

    const tileType = this.getTileTypeFromStruct(struct);
    const ambit = struct.operating_ambit.toUpperCase();
    const mapId = this.gameState[mapType]?.mapId ?? null;

    // Remove pending build from gameState
    if (tileType && removePendingBuild) {
      this.gameState.removePendingBuild(tileType, ambit, struct.slot, struct.owner);

      if (!animationToAutoplay) {
        animationToAutoplay = this.animationEventFactory.makeDeploymentAnimationEvent(
          struct.id,
          ambit,
          mapId
        );
      }
    }

    // Dispatch event to update the struct layer
    if (renderStruct) {
      const renderStructEvent = new RenderStructEvent(
        this.gameState[mapType].mapId,
        struct,
        animationToAutoplay
      );
      window.dispatchEvent(renderStructEvent);
    } else if (
      tileType
      && mapId
      && wasOnline !== null
      && wasOnline !== struct.isOnline()
      && !this.gameState.animationEventQueue?.isStructAnimating(struct.id)
    ) {
      // ONLINE/OFFLINE transitions swap the struct still for an active-loop
      // animation on extractors/refineries; refresh the viewer without a full
      // re-render so in-flight animations aren't torn down. Skip while this
      // struct has a current or queued animation — showStructStill() runs again
      // when that animation completes (showStructStillAfterAnimation).
      window.dispatchEvent(new ShowStructStillEvent(mapId, struct.id));
    }

    const renderStructHUDEvent = new RenderStructHUDEvent(this.gameState[mapType].mapId, struct);
    window.dispatchEvent(renderStructHUDEvent);

    // Dispatch event to update the tile selection layer's struct ID
    if (tileType) {
      const updateTileEvent = new UpdateTileStructIdEvent(
        this.gameState[mapType].mapId,
        tileType,
        ambit,
        struct.slot,
        struct.owner,
        struct.id
      );
      window.dispatchEvent(updateTileEvent);

      // Dispatch event to refresh action bar if this struct's tile is currently selected
      const refreshActionBarEvent = new RefreshActionBarIfSelectedEvent(
        tileType,
        ambit,
        struct.slot,
        struct.owner,
        struct.id
      );
      window.dispatchEvent(refreshActionBarEvent);
    }

    return struct;
  }

  /**
   * Ends target selection for a struct that can no longer act.
   *
   * @param {string|null} mapId
   */
  cancelTargetSelection(mapId) {
    this.gameState.actionBarLock.clearFromNotification();

    if (mapId) {
      window.dispatchEvent(new ClearAttackTargetsEvent(mapId));
      window.dispatchEvent(new ClearMoveTargetsEvent(mapId));
      window.dispatchEvent(new ClearDefendTargetsEvent(mapId));
    }
  }

  /**
   * @param {Struct} struct
   * @param {string} playerType
   */
  getMapIdByPlayerTypeAndStruct(struct, playerType) {

    let onPlanet = (struct.location_type === 'fleet')
      ? this.gameState.keyPlayers[playerType].fleet?.location_id
      : struct.location_id;

    if (this.gameState.alphaBaseMap.planet && onPlanet === this.gameState.alphaBaseMap.planet.id) {
      return this.gameState.alphaBaseMap.mapId;
    }

    if (this.gameState.raidMap.planet && onPlanet === this.gameState.raidMap.planet.id) {
      return this.gameState.raidMap.mapId;
    }

    return null;
  }
}
