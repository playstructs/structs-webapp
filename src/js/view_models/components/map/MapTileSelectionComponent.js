import {AbstractViewModelComponent} from "../../../framework/AbstractViewModelComponent";
import {
  MAP_COL_ATTACKER_COMMAND, MAP_COL_ATTACKER_FLEET, MAP_COL_DEFENDER_COMMAND, MAP_COL_DEFENDER_FLEET,
  MAP_COL_DEFENDER_PLANETARY, MAP_COL_DIVIDER, MAP_DEFAULT_FLEET_COL_COUNT,
  MAP_TILE_ROWS_PER_AMBIT, MAP_TILE_TYPES, MAP_TRANSITION_TILE_LABELS,
  MAP_DEFAULT_COMMAND_COL_COUNT
} from "../../../constants/MapConstants";
import {AMBITS} from "../../../constants/Ambits";
import {EVENTS} from "../../../constants/Events";
import {HUDViewModel} from "../../HUDViewModel";
import {Planet} from "../../../models/Planet";
import {Player} from "../../../models/Player";
import {STRUCT_ACTIONS, STRUCT_WEAPON_SYSTEM} from "../../../constants/StructConstants";
import {ClearMoveTargetsEvent} from "../../../events/ClearMoveTargetsEvent";
import {ClearDefendTargetsEvent} from "../../../events/ClearDefendTargetsEvent";
import {ClearAttackTargetsEvent} from "../../../events/ClearAttackTargetsEvent";
import {ClearTileSelectionEvent} from "../../../events/ClearTileSelectionEvent";
import {PLAYER_TYPES} from "../../../constants/PlayerTypes";
import {AttackTargetUtil} from "../../../util/AttackTargetUtil";
import {TARGET_SELECTED_VARIANTS, TargetSelectedIndicator} from "./TargetSelectedIndicator";

/** Actions that wait on the player to click a target on the map. */
const TARGET_SELECTION_ACTIONS = [
  STRUCT_ACTIONS.MOVE,
  STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON,
  STRUCT_ACTIONS.ATTACK_SECONDARY_WEAPON,
  STRUCT_ACTIONS.DEFENSE_SET
];


export class MapTileSelectionComponent extends AbstractViewModelComponent {

  /**
   * @param {GameState} gameState
   * @param {SigningClientManager} signingClientManager
   * @param {StructManager} structManager
   * @param {string[]} mapColBreakdown
   * @param {Planet|null} planet
   * @param {Player|null} defender
   * @param {Player|null} attacker
   * @param {Fleet|null} defenderFleet
   * @param {Fleet|null} attackerFleet
   * @param {string} containerId - The ID of the DOM container element for this tile selection layer
   * @param {string} mapId
   */
  constructor(
    gameState,
    signingClientManager,
    structManager,
    mapColBreakdown,
    planet,
    defender,
    attacker,
    defenderFleet,
    attackerFleet,
    containerId = "",
    mapId = ""
  ) {
    super(gameState);
    this.signingClientManager = signingClientManager;
    this.structManager = structManager;
    this.attackTargetUtil = new AttackTargetUtil(gameState, structManager);
    this.mapColBreakdown = mapColBreakdown;
    this.dividerIndex = this.mapColBreakdown.lastIndexOf(MAP_COL_DIVIDER);
    this.containerId = containerId;
    this.mapId = mapId;

    /** @type {Planet} */
    this.planet = planet;

    /** @type {Player} */
    this.defender = defender;

    /** @type {Player} */
    this.attacker = attacker;

    /** @type {Fleet} */
    this.defenderFleet = defenderFleet;

    /** @type {Fleet} */
    this.attackerFleet = attackerFleet;

    /**
     * Window listeners added by initPageCode, so destroy() can remove them.
     * The map builds a new instance on every render; without this, each old
     * instance kept listening for the rest of the session.
     * @type {{event: string, handler: function}[]}
     */
    this.windowEventHandlers = [];

    TargetSelectedIndicator.preload();
  }

  /**
   * @param {string} eventName
   * @param {function} handler
   */
  addWindowEventListenerTracked(eventName, handler) {
    window.addEventListener(eventName, handler);
    this.windowEventHandlers.push({event: eventName, handler});
  }

  /**
   * Remove the window listeners added by initPageCode. The tile elements and
   * their click listeners go with the markup the map replaces on render.
   */
  destroy() {
    this.windowEventHandlers.forEach(({event, handler}) => window.removeEventListener(event, handler));
    this.windowEventHandlers = [];
  }

  /**
   * @param {number} col
   * @return {string}
   */
  getTileSide(col) {
    if (col < this.dividerIndex) {
      return 'left';
    } else if (col === this.dividerIndex) {
      return '';
    } else {
      return 'right';
    }
  }

  /**
   * @param {string} tileType the tile type. See MAP_TILE_TYPES constant array.
   * @param {string} side the side of the map the tile is on
   * @param {string} playerId the ID of the player that owns the tile or empty if no one does such as a transition tile.
   * @param {string} ambit the ambit the tile is in or empty if it's a transition tile.
   * @param {string|number} slot the planetary or fleet slot number. Empty if it's not a command, planetary, fleet or command tile.
   * @param {string} structId the ID of the struct occupying the tile or empty if the tile is not occupied.
   * @param {string} tileLabel a custom tile label that is displayed in the action bar. Used for transition tiles.
   * @return {string}
   */
  renderSelectionTileHTML(
    tileType,
    side = "",
    playerId = "",
    ambit = "",
    slot = "",
    structId = "",
    tileLabel = ""
  ) {
    return `
      <a
        class="map-tile-selection-tile"
        data-tile-type="${tileType}"
        data-side="${side}"
        data-player-id="${playerId}"
        data-ambit="${ambit}"
        data-slot="${slot}"
        data-struct-id="${structId}"
        data-tile-label="${tileLabel}"
        href="javascript: void(0)"
        role="button"
      >
      </a>
    `;
  }

  /**
   * @param {string} mapColType
   * @param {string} tileLabel the label for the fog of war tile. Should be the current ambit for
   *   ambit rows or the transition tile label for transition rows.
   * @return {string}
   */
  renderFogOfWarTileHTML(mapColType, tileLabel = '') {
    if (this.attacker) {
      return '';
    }

    const mapColTypeLastIndex = this.mapColBreakdown.lastIndexOf(mapColType);
    const dividerIndex = this.mapColBreakdown.lastIndexOf(MAP_COL_DIVIDER);
    const attackerSide = (this.mapColBreakdown[0] === MAP_COL_ATTACKER_COMMAND) ? 'LEFT' : 'RIGHT';

    if (dividerIndex === -1 || mapColTypeLastIndex === -1) {
      throw new Error('Divider or map col type not found');
    }

    if (
      mapColType === MAP_COL_DIVIDER
      || (attackerSide === 'RIGHT' && dividerIndex < mapColTypeLastIndex)
      || (attackerSide === 'LEFT' && mapColTypeLastIndex < dividerIndex)
    ) {
      return this.renderSelectionTileHTML(
        MAP_TILE_TYPES.FOG_OF_WAR,
        attackerSide.toLowerCase(),
        '',
        '',
        '',
        '',
        tileLabel
      );
    }

    return '';
  }

  /**
   * Determine what the transition tile's label should be based on the current ambit and previous ambit.
   *
   * @param {string} topAmbit
   * @param {string} bottomAmbit
   * @param {boolean} isFinalTransition
   * @return {string}
   */
  getTransitionTileLabel(
    topAmbit,
    bottomAmbit,
    isFinalTransition = false
  ) {
    let label;

    if (isFinalTransition) {
      label = bottomAmbit.toUpperCase();
    } else if (topAmbit === AMBITS.SPACE && bottomAmbit === AMBITS.AIR) {
      label = MAP_TRANSITION_TILE_LABELS.ATMOSPHERE;
    } else if (
      (topAmbit === AMBITS.SPACE || topAmbit === AMBITS.AIR)
      && (bottomAmbit === AMBITS.LAND || bottomAmbit === AMBITS.WATER)
    ) {
      label = MAP_TRANSITION_TILE_LABELS.HORIZON;
    } else if (topAmbit === AMBITS.LAND && bottomAmbit === AMBITS.WATER) {
      label = MAP_TRANSITION_TILE_LABELS.SHORE;
    } else {
      label = bottomAmbit.toUpperCase();
    }

    return label;
  }

  /**
   * @param {string} topAmbit the ambit that is on top in the transition
   * @param {string} bottomAmbit the ambit that is on the bottom in the transition
   * @param {boolean} isInFinalTransitionPosition is this for the final transition of the map
   * @param {number|null} totalAmbits the total number of ambits in the ambit
   * @param {number|null} bottomAmbitIndex the ambit index of the bottom ambit
   * @return {string} the row of selection tiles for the whole transition row
   */
  renderTransitionRowHTML(
    topAmbit,
    bottomAmbit,
    isInFinalTransitionPosition = false,
    totalAmbits = null,
    bottomAmbitIndex= null
  ) {
    const isFinalTransition = isInFinalTransitionPosition && (bottomAmbitIndex === (totalAmbits - 1));

    if (isInFinalTransitionPosition && !isFinalTransition) {
      return '';
    }

    let tiles = '';
    const tileLabel = this.getTransitionTileLabel(topAmbit, bottomAmbit, isFinalTransition);

    for (let c = 0; c < this.mapColBreakdown.length; c++) {
      tiles += this.renderFogOfWarTileHTML(this.mapColBreakdown[c], tileLabel)
        || this.renderSelectionTileHTML(
          MAP_TILE_TYPES.TRANSITION,
          this.getTileSide(c),
          '',
          '',
          '',
          '',
          tileLabel
        );
    }

    return `
      <div class="map-tile-selection-row">
        ${tiles}
      </div>
    `;
  }

  /**
   * Creates a command slot tracker object for an ambit.
   * Each command column type gets 1 usable slot per ambit.
   *
   * @return {Object} commandSlotTracker
   */
  createCommandSlotTracker() {
    return {
      [MAP_COL_DEFENDER_COMMAND]: MAP_DEFAULT_COMMAND_COL_COUNT,
      [MAP_COL_ATTACKER_COMMAND]: MAP_DEFAULT_COMMAND_COL_COUNT,
    };
  }

  /**
   * @param {string} mapColType
   * @param {string} side
   * @param {string} ambit
   * @param {Object} commandSlotTracker
   * @return {string}
   */
  renderCommandTileHTML(
    mapColType,
    side,
    ambit,
    commandSlotTracker
  ) {
    let playerId = '';
    let fleetId = '';
    let fleet = null;

    if (mapColType === MAP_COL_DEFENDER_COMMAND) {
      playerId = this.defender.id;
      fleetId = this.defender.fleet_id;
      fleet = this.defenderFleet;
    } else if (mapColType === MAP_COL_ATTACKER_COMMAND) {
      playerId = this.attacker.id;
      fleetId = this.attacker.fleet_id;
      fleet = this.attackerFleet;
    } else {
      return '';
    }

    // Check if there's an available command slot for this column type
    const hasAvailableSlot = commandSlotTracker[mapColType] > 0;

    if (hasAvailableSlot) {
      commandSlotTracker[mapColType]--;
    }

    const tileType = hasAvailableSlot
      ? MAP_TILE_TYPES.COMMAND
      : MAP_TILE_TYPES.COMMAND_BLOCKED;

    // Command structs are always slot 0
    const structId = hasAvailableSlot 
      ? this.structManager.getStructIdByPositionAndPlayerId(
        playerId,
        'fleet',
        fleetId,
        this.planet.id,
        ambit,
        0,
        true,
        fleet
      )
      : '';

    return this.renderSelectionTileHTML(
      tileType,
      side,
      playerId,
      ambit,
      hasAvailableSlot ? 0 : '',
      structId
    );
  }

  /**
   * @param {string} mapColType
   * @param {string} side
   * @param {string} ambit
   * @param {string} slot
   * @return {string}
   */
  renderPlanetaryTileHTML(
    mapColType,
    side,
    ambit,
    slot
  ) {
    if (mapColType !== MAP_COL_DEFENDER_PLANETARY) {
      return '';
    }

    const tileType = (slot === '')
      ? MAP_TILE_TYPES.PLANETARY_BLOCKED
      : MAP_TILE_TYPES.PLANETARY_SLOT;

    const structId = slot !== '' 
      ? this.structManager.getStructIdByPositionAndPlayerId(
        this.defender.id,
        'planet',
        this.planet.id,
        this.planet.id,
        ambit,
        slot,
        false,
        this.defenderFleet
      )
      : '';

    return this.renderSelectionTileHTML(
      tileType,
      side,
      this.defender.id,
      ambit,
      slot,
      structId
    );
  }

  /**
   * @param {string} mapColType
   * @param {string} side
   * @param {string} ambit
   * @param {string} slot
   * @return {string}
   */
  renderDefenderFleetTileHTML(
    mapColType,
    side,
    ambit,
    slot
  ) {
    if (mapColType !== MAP_COL_DEFENDER_FLEET) {
      return '';
    }

    const structId = slot !== ''
      ? this.structManager.getStructIdByPositionAndPlayerId(
        this.defender.id,
        'fleet',
        this.defender.fleet_id,
        this.planet.id,
        ambit,
        slot,
        false,
        this.defenderFleet
      )
      : '';

    return this.renderSelectionTileHTML(
      MAP_TILE_TYPES.FLEET,
      side,
      this.defender.id,
      ambit,
      slot,
      structId
    );
  }

  /**
   * @param {string} mapColType
   * @param {string} side
   * @param {string} ambit
   * @param {string} slot
   * @return {string}
   */
  renderAttackerFleetTileHTML(
    mapColType,
    side,
    ambit,
    slot
  ) {
    if (mapColType !== MAP_COL_ATTACKER_FLEET) {
      return '';
    }

    const structId = slot !== ''
      ? this.structManager.getStructIdByPositionAndPlayerId(
        this.attacker.id,
        'fleet',
        this.attacker.fleet_id,
        this.planet.id,
        ambit,
        slot,
        false,
        this.attackerFleet
      )
      : '';

    return this.renderSelectionTileHTML(
      MAP_TILE_TYPES.FLEET,
      side,
      this.attacker.id,
      ambit,
      slot,
      structId
    );
  }

  /**
   * @param {string} mapColType
   * @param {string} ambit
   * @return {string}
   */
  renderDividerTileHTML(
    mapColType,
    ambit
  ) {
    if (mapColType !== MAP_COL_DIVIDER) {
      return '';
    }

    return this.renderSelectionTileHTML(
      MAP_TILE_TYPES.DIVIDER,
      '',
      '',
      ambit
    );
  }

  /**
   * @param {string} targetColType
   * @return {{first: null|number, last: null|number}}
   */
  findFirstAndLastOccurrencesOfColType(targetColType) {
    let firstOccurrence = null;
    let lastOccurrence = null;

    for(let i = 0; i < this.mapColBreakdown.length; i++) {

      if (this.mapColBreakdown[i] !== targetColType) {
        continue;
      }

      if (firstOccurrence === null) {
        firstOccurrence = i;
      }

      lastOccurrence = i;
    }

    return {
      first: firstOccurrence,
      last: lastOccurrence
    }

  }

  /**
   * @param {string} targetColType
   * @param {number} currentMapRowIndex
   * @param {number} currentMapColIndex
   * @param {number} totalSlots
   * @return {string}
   */
  calcSlotNumber(
    targetColType,
    currentMapRowIndex,
    currentMapColIndex,
    totalSlots
  ) {
    let targetColTypeOccurrences = this.findFirstAndLastOccurrencesOfColType(targetColType);

    const tilesOfTargetTypePerRow = (targetColTypeOccurrences.last - targetColTypeOccurrences.first) + 1;

    // Slot indexing from right to left
    const slotsToReserveThisRow = (targetColTypeOccurrences.last - currentMapColIndex);
    let slotNumber = slotsToReserveThisRow + currentMapRowIndex * tilesOfTargetTypePerRow;

    // Slot indexing from left to right
    if (this.mapColBreakdown[0] === MAP_COL_ATTACKER_COMMAND) {
      const slotsAssignedThisRow = currentMapColIndex - targetColTypeOccurrences.first;
      slotNumber = slotsAssignedThisRow + currentMapRowIndex * tilesOfTargetTypePerRow;
    }

    return (slotNumber >= totalSlots) ? '' : `${slotNumber}`;
  }

  /**
   * @param {HTMLElement|object} tile
   */
  clearFocusCursorFromTile(tile) {
    tile.classList.remove('focus-source');
    tile.classList.remove('focus-friendly');
    tile.classList.remove('focus-neutral');
    tile.classList.remove('focus-enemy');
  }

  /**
   * Clear the focus cursor
   *
   * @param {boolean} clearSelected if true, clear the currently selected tile too
   */
  clearFocusCursor(clearSelected = true) {
    document.querySelectorAll('a.map-tile-selection-tile.focus-source').forEach(focusedTile => {
      if (clearSelected || !HUDViewModel.isCurrentSelectedTile(focusedTile)) {
        this.clearFocusCursorFromTile(focusedTile);
      }
    });
  }

  /**
   * Add the relevant focus cursor to a selected tile.
   * Use this when you select a tile without an action engaged.
   *
   * @param {HTMLElement|object} tile
   * @param {boolean} clearSelected if false, don't clear the currently selected tile
   */
  addFocusToSourceTile(tile, clearSelected = true) {
    this.clearFocusCursor(clearSelected);

    tile.classList.add('focus-source');

    if (tile.dataset.side === 'left' && tile.dataset.playerId) {
      tile.classList.add('focus-friendly');
    } else if (tile.dataset.side === 'right' && tile.dataset.playerId) {
      tile.classList.add('focus-enemy');
    } else {
      tile.classList.add('focus-neutral');
    }
  }

  /**
   * Build CSS selector for finding a tile by position.
   *
   * @param {string} tileType
   * @param {string} ambit
   * @param {number} slot
   * @param {string} playerId
   * @return {string}
   */
  buildTileSelector(tileType, ambit, slot, playerId) {
    return `.map-tile-selection-tile[data-tile-type="${tileType}"][data-ambit="${ambit}"][data-slot="${slot}"][data-player-id="${playerId}"]`;
  }

  /**
   * Update a tile's struct ID attribute.
   *
   * @param {string} tileType
   * @param {string} ambit
   * @param {number} slot
   * @param {string} playerId
   * @param {string} structId
   * @param {string|null} replacedStructId when given, a tile that already holds another struct is left alone
   */
  updateTileStructId(tileType, ambit, slot, playerId, structId, replacedStructId = null) {
    const selector = this.buildTileSelector(tileType, ambit, slot, playerId);
    const tileElement = document.getElementById(this.containerId).querySelector(selector);
    if (tileElement) {
      const heldStructId = tileElement.getAttribute('data-struct-id');
      if (replacedStructId && heldStructId && heldStructId !== replacedStructId) {
        return;
      }
      tileElement.setAttribute('data-struct-id', structId);
    }
  }

  /**
   * Show move target indicators on valid empty command tiles.
   */
  showMoveTargets() {
    const container = document.getElementById(this.containerId);
    const playerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
    const structBeingMoved = this.gameState.actionBarLock.getActionSourceStruct();

    // Get all command tiles on the player's side (defender) that are empty
    const commandTiles = container.querySelectorAll(
      `.map-tile-selection-tile[data-tile-type="${MAP_TILE_TYPES.COMMAND}"][data-player-id="${playerId}"]`
    );

    commandTiles.forEach(tile => {
      const structId = tile.getAttribute('data-struct-id');
      const tileAmbit = tile.getAttribute('data-ambit');

      // Only show indicator on empty tiles in the same ambit (command structs move within ambit)
      // or empty tiles in any ambit if the struct can move across ambits
      const structType = this.gameState.structTypes.getStructTypeById(structBeingMoved.type);
      const possibleAmbits = structType.possible_ambit_array || [structBeingMoved.operating_ambit.toLowerCase()];

      if (!structId && possibleAmbits.includes(tileAmbit.toLowerCase())) {
        tile.classList.add('focus-move');
      }
    });
  }

  /**
   * Clear all move target indicators.
   */
  clearMoveTargets() {
    const container = document.getElementById(this.containerId);
    container.querySelectorAll('.map-tile-selection-tile.focus-move').forEach(tile => {
      tile.classList.remove('focus-move');
    });
  }

  /**
   * Handle a click on a defend target tile.
   *
   * @param {HTMLElement} tile - The tile that was clicked
   */
  async handleDefendTargetClick(tile) {
    const protectedStructId = tile.getAttribute('data-struct-id');
    if (!protectedStructId) {
      return;
    }

    TargetSelectedIndicator.play(tile, TARGET_SELECTED_VARIANTS.FRIENDLY);

    // Clear defend target indicators
    window.dispatchEvent(new ClearDefendTargetsEvent(this.mapId));

    const defendingStruct = this.gameState.actionBarLock.getActionSourceStruct();
    const defendingStructType = this.gameState.structTypes.getStructTypeById(defendingStruct.type);

    // Send defend set message to chain
    await this.gameState.actionBarLock.run(() => this.signingClientManager.queueMsgStructDefenseSet(
      defendingStruct.id,
      protectedStructId,
      defendingStructType.defend_change_charge
    ));
  }

  /**
   * Handle a click on a valid attack target tile.
   *
   * @param {HTMLElement} tile - The tile that was clicked
   * @param {string} currentAction - The current action (ATTACK_PRIMARY_WEAPON or ATTACK_SECONDARY_WEAPON)
   */
  async handleAttackTargetClick(tile, currentAction) {
    const targetStructId = tile.getAttribute('data-struct-id');
    if (!targetStructId) {
      return;
    }

    TargetSelectedIndicator.play(tile, TARGET_SELECTED_VARIANTS.ENEMY);

    // Clear attack target indicators
    window.dispatchEvent(new ClearAttackTargetsEvent(this.mapId));

    const attackingStruct = this.gameState.actionBarLock.getActionSourceStruct();
    const attackingStructType = this.gameState.structTypes.getStructTypeById(attackingStruct.type);
    const isPrimaryWeapon = currentAction === STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON;
    const weaponSystem = isPrimaryWeapon
      ? STRUCT_WEAPON_SYSTEM.PRIMARY_WEAPON
      : STRUCT_WEAPON_SYSTEM.SECONDARY_WEAPON;
    const weaponCharge = isPrimaryWeapon
      ? attackingStructType.primary_weapon_charge
      : attackingStructType.secondary_weapon_charge;

    // Send attack message to chain
    await this.gameState.actionBarLock.run(() => this.signingClientManager.queueMsgStructAttack(
      attackingStruct.id,
      [targetStructId],
      weaponSystem,
      weaponCharge
    ));
  }

  /**
   * Handle a click on a move target tile.
   *
   * @param {HTMLElement} tile - The tile that was clicked
   */
  async handleMoveTargetClick(tile) {
    TargetSelectedIndicator.play(tile, TARGET_SELECTED_VARIANTS.NEUTRAL);

    const ambit = tile.getAttribute('data-ambit');
    const slot = parseInt(tile.getAttribute('data-slot'), 10);
    const structBeingMoved = this.gameState.actionBarLock.getActionSourceStruct();
    const structBeingMovedType = this.gameState.structTypes.getStructTypeById(structBeingMoved.type);

    // Send move message to chain
    const succeeded = await this.gameState.actionBarLock.run(() => this.signingClientManager.queueMsgStructMove(
      structBeingMoved.id,
      structBeingMoved.location_type,
      ambit,
      slot,
      structBeingMovedType.move_charge
    ));
    if (!succeeded) return;

    if (
      HUDViewModel.currentSelectedTile
      && HUDViewModel.currentSelectedTile.structId === structBeingMoved.id
    ) {
      HUDViewModel.updateSelectedTilePosition(tile, structBeingMoved.id);
    }

    // Update focus to the new tile
    this.addFocusToSourceTile(tile);

    // Dispatch event to clear move targets on all maps
    window.dispatchEvent(new ClearMoveTargetsEvent(this.mapId));
  }

  /**
   * Handle a click while an action is waiting on the player to pick a target.
   *
   * Only a valid target does anything. Any other click, including an empty
   * tile, leaves the player picking a target with the same unit focused, so it
   * can't be mistaken for the action having gone through. The action is
   * cancelled from its button on the action bar instead.
   *
   * @param {HTMLElement} tile - The tile that was clicked
   * @param {string} currentAction - One of TARGET_SELECTION_ACTIONS
   */
  async handleTargetSelectionClick(tile, currentAction) {
    // Spectators can select and inspect tiles, but never pick a target for an action.
    if (this.gameState.spectatorMode) {
      return;
    }

    // The lock holds the struct as it was when the action was opened.
    const actingStruct = this.structManager.getStructById(this.gameState.actionBarLock.getActionSourceStruct()?.id);
    if (!actingStruct || actingStruct.isDestroyed()) {
      this.structManager.cancelTargetSelection(this.mapId);
      return;
    }

    if (currentAction === STRUCT_ACTIONS.MOVE) {
      if (tile.classList.contains('focus-move')) {
        await this.handleMoveTargetClick(tile);
      }
      return;
    }

    if (currentAction === STRUCT_ACTIONS.DEFENSE_SET) {
      const structId = tile.getAttribute('data-struct-id');
      const playerId = tile.getAttribute('data-player-id');
      const defendingStruct = this.gameState.actionBarLock.getActionSourceStruct();

      const protectedStruct = this.structManager.getStructById(structId);

      // A friendly struct other than the defending struct itself. A wreck keeps
      // its tile until it is swept, but can no longer be defended.
      const isValidTarget = protectedStruct
        && !protectedStruct.isDestroyed()
        && structId !== defendingStruct.id
        && playerId === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;

      if (isValidTarget) {
        await this.handleDefendTargetClick(tile);
      }
      return;
    }

    const targetStructId = tile.getAttribute('data-struct-id');
    const attackingStruct = this.gameState.actionBarLock.getActionSourceStruct();
    const weaponAmbitsArray = this.attackTargetUtil.getActiveWeaponAmbitsArray();

    if (this.attackTargetUtil.isValidTargetById(targetStructId, attackingStruct, weaponAmbitsArray)) {
      await this.handleAttackTargetClick(tile, currentAction);
    }
  }

  initPageCode() {
    const container = document.getElementById(this.containerId);

    container.querySelectorAll('a.map-tile-selection-tile').forEach(tile => {
      tile.addEventListener('click', async (e) => {
        if (this.gameState.actionBarLock.isLocked()) {
          return;
        }

        if (
          !this.gameState.actionBarLock.getCurrentAction()
          && HUDViewModel.isCurrentSelectedTile(e.currentTarget)
        ) {
          window.dispatchEvent(new ClearTileSelectionEvent());
          return;
        }

        const currentAction = this.gameState.actionBarLock.getCurrentAction();

        if (TARGET_SELECTION_ACTIONS.includes(currentAction)) {
          await this.handleTargetSelectionClick(e.currentTarget, currentAction);
          return;
        }

        this.addFocusToSourceTile(e.currentTarget);
        HUDViewModel.showActionBar(e.currentTarget);
        console.log(e.currentTarget);
      });
    });

    // Listen for UPDATE_TILE_STRUCT_ID events
    this.addWindowEventListenerTracked(EVENTS.UPDATE_TILE_STRUCT_ID, (event) => {
      if (event.mapId === this.mapId) {
        this.updateTileStructId(
          event.tileType,
          event.ambit,
          event.slot,
          event.playerId,
          event.structId,
          event.replacedStructId
        );
      }
    });

    this.addWindowEventListenerTracked(EVENTS.CLEAR_TILE_SELECTION, (event) => {
      this.clearFocusCursor(event.clearSelected);
    });

    // Listen for SHOW_MOVE_TARGETS events
    this.addWindowEventListenerTracked(EVENTS.SHOW_MOVE_TARGETS, (event) => {
      if (event.mapId === this.mapId) {
        this.showMoveTargets();
      }
    });

    // Listen for CLEAR_MOVE_TARGETS events
    this.addWindowEventListenerTracked(EVENTS.CLEAR_MOVE_TARGETS, (event) => {
      if (event.mapId === this.mapId) {
        this.clearMoveTargets();
      }
    });

    this.addWindowEventListenerTracked(EVENTS.ANIMATION, (event) => {
      if (event.mapId === this.mapId) {
        const selector = `.map-tile-selection-tile[data-struct-id="${event.structId}"]`;
        const tileElement = document.getElementById(this.containerId).querySelector(selector);
        if (tileElement) {
          this.addFocusToSourceTile(tileElement, false);
        }
      }
    });

    this.addWindowEventListenerTracked(EVENTS.ANIMATION_END, (event) => {
      if (event.mapId === this.mapId) {
        const selector = `.map-tile-selection-tile[data-struct-id="${event.structId}"]`;
        const tileElement = document.getElementById(this.containerId).querySelector(selector);
        if (tileElement && !HUDViewModel.isCurrentSelectedTile(tileElement)) {
          this.clearFocusCursorFromTile(tileElement);
        }
      }
    });
  }

  /**
   * @return {string}
   */
  renderHTML() {
    let html = '';
    let previousAmbit = '';

    const planetAmbits = this.planet.getAmbits();

    for (let a = 0; a < planetAmbits.length; a++) {

      const currentAmbit = planetAmbits[a];
      const numPlanetarySlots = this.planet.getPlanetarySlotsByAmbit(currentAmbit, this.gameState.structTypes);
      const totalFleetSlotsPerAmbitPerPlayer = MAP_TILE_ROWS_PER_AMBIT * MAP_DEFAULT_FLEET_COL_COUNT;
      const commandSlotTracker = this.createCommandSlotTracker();

      html += this.renderTransitionRowHTML(previousAmbit, currentAmbit);

      for (let r = 0; r < MAP_TILE_ROWS_PER_AMBIT; r++) {

        html += `<div class="map-tile-selection-row">`;

        for (let c = 0; c < this.mapColBreakdown.length; c++) {

          const mapColType = this.mapColBreakdown[c];
          let side = this.getTileSide(c);

          html += this.renderFogOfWarTileHTML(mapColType, currentAmbit.toUpperCase())
            || this.renderCommandTileHTML(mapColType, side, currentAmbit, commandSlotTracker)
            || this.renderPlanetaryTileHTML(
              mapColType,
              side,
              currentAmbit,
              this.calcSlotNumber(MAP_COL_DEFENDER_PLANETARY, r, c, numPlanetarySlots)
            )
            || this.renderDefenderFleetTileHTML(
              mapColType,
              side,
              currentAmbit,
              this.calcSlotNumber(MAP_COL_DEFENDER_FLEET, r, c, totalFleetSlotsPerAmbitPerPlayer)
            )
            || this.renderAttackerFleetTileHTML(
              mapColType,
              side,
              currentAmbit,
              this.calcSlotNumber(MAP_COL_ATTACKER_FLEET, r, c, totalFleetSlotsPerAmbitPerPlayer)
            )
            || this.renderDividerTileHTML(mapColType, currentAmbit)
          ;
        }

        html += `</div>`;
      }

      html += this.renderTransitionRowHTML(
        previousAmbit,
        currentAmbit,
        true,
        planetAmbits.length,
        a
      );

      previousAmbit = currentAmbit;
    }

    return html;
  }
}
