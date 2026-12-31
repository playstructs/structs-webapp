import {AbstractViewModelComponent} from "../../../framework/AbstractViewModelComponent";
import {EVENTS} from "../../../constants/Events";
import {MAP_CONTAINER_IDS, MAP_TILE_TYPE_ICONS, MAP_TILE_TYPES} from "../../../constants/MapConstants";
import {PLAYER_TYPES} from "../../../constants/PlayerTypes";
import {DeployOffcanvas} from "../offcanvas/DeployOffcanvas";
import {Struct} from "../../../models/Struct";
import {StructType} from "../../../models/StructType";
import {STRUCT_ACTIONS, STRUCT_CATEGORIES, STRUCT_EQUIPMENT_ICON_MAP, STRUCT_STATUS_FLAGS} from "../../../constants/StructConstants";
import {ShowMoveTargetsEvent} from "../../../events/ShowMoveTargetsEvent";
import {ClearMoveTargetsEvent} from "../../../events/ClearMoveTargetsEvent";
import {ShowDefendTargetsEvent} from "../../../events/ShowDefendTargetsEvent";
import {ClearDefendTargetsEvent} from "../../../events/ClearDefendTargetsEvent";
import {ShowAttackTargetsEvent} from "../../../events/ShowAttackTargetsEvent";
import {ClearAttackTargetsEvent} from "../../../events/ClearAttackTargetsEvent";
import {TASK_TYPES} from "../../../constants/TaskTypes";
import {NumberFormatter} from "../../../util/NumberFormatter";
import {ShowStructStillEvent} from "../../../events/ShowStructStillEvent";
import {RefreshActionBarEvent} from "../../../events/RefreshActionBarEvent";
import {ConsumeAlphaOffcanvas} from "../offcanvas/ConsumeAlphaOffcanvas";
import {ProductionOffcanvas} from "../offcanvas/ProductionOffcanvas";
import {PRODUCTION_MENUS} from "../../../constants/ProductionConstants";
import {PfpViewerComponent} from "../PfpViewerComponent";

export class ActionBarComponent extends AbstractViewModelComponent {

  /**
   * @param {GameState} gameState
   * @param {SigningClientManager} signingClientManager
   * @param {StructManager} structManager
   * @param {TaskManager} taskManager
   * @param {AlphaManager} alphaManager
   * @param {GrassManager} grassManager
   * @param {string} playerType
   * @param {string} align left or right
   * @param {string} id
   */
  constructor(
    gameState,
    signingClientManager,
    structManager,
    taskManager,
    alphaManager,
    grassManager,
    playerType,
    align,
    id
  ) {
    super(gameState);

    this.playerType = playerType;
    this.signingClientManager = signingClientManager;
    this.structManager = structManager;
    this.taskManager = taskManager;
    this.alphaManager = alphaManager;
    this.grassManager = grassManager;
    this.numberFormatter = new NumberFormatter();

    /* Style */
    this.theme = this.playerType === PLAYER_TYPES.PLAYER ? 'player' : 'enemy';
    this.themeClass = `sui-theme-${this.theme}`;
    this.align = align;

    /* IDs */
    this.id = id;
    this.playerChunkId = `${this.playerType}-action-bar-player-chunk`;
    this.playerChunkPortraitId = `${this.playerType}-action-bar-portrait`;
    this.playerChunkPortraitImageId = `${this.playerType}-action-bar-portrait-image`;
    this.playerChunkBatteryId = `${this.playerType}-action-bar-battery`;
    this.connectorId = `${this.playerType}-action-bar-connector`;
    this.actionChunkId = `${this.playerType}-action-bar-action-chunk`;
    this.headerScreenId = `${this.playerType}-action-bar-header`;
    this.propertiesScreenId = `${this.playerType}-action-bar-properties-screen`;
    this.progressBarId = `${this.playerType}-action-bar-progress-bar`;
    this.undiscoveredOreContainerId = `${this.playerType}-action-bar-undiscovered-or-container`;
    this.oreReadyContainerId = `${this.playerType}-action-bar-ore-ready-container`;
    this.inProgressValueContainerId = `${this.playerType}-action-bar-progress-bar-in-progress-value`;
    this.panelSwitchId = `${this.playerType}-action-bar-panel-switch`;

    /* Profile Chunk */
    this.profileClickHandler = function () {};
    this.batteryfilledClass = 'sui-mod-filled';

    /** @type {string|null} Signature of the pfp currently rendered in the portrait. */
    this.renderedPfpSignature = undefined;

    /**
     * Currently selected struct
     * @type {Struct|null}
     */
    this.selectedStruct = null;
  }

  /**
   * Currently selected struct ID if there is one.
   * @return {string|null}
   */
  getSelectedStructId() {
    return this.selectedStruct ? this.selectedStruct.id : null;
  }

  clearSelectedStruct() {
    this.selectedStruct = null;
  }

  /**
   * @param {string} playerType See PLAYER_TYPES
   * @return {boolean}
   */
  isKeyPlayerOverloaded(playerType) {
    const player = this.gameState.keyPlayers[playerType].player;
    return !!player && player.isOverloaded();
  }

  /**
   * @param {ChargeLevelChangedEvent} event
   */
  updateActionButtons(event) {
    if (
      !this.gameState.spectatorMode
      && this.playerType === PLAYER_TYPES.PLAYER
      && event.playerId === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id
      && !this.isKeyPlayerOverloaded(PLAYER_TYPES.PLAYER)
      && this.selectedStruct
      && this.selectedStruct.isOnline()
    ) {
      const charge = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].getCharge(this.gameState.currentBlockHeight);
      const actionButtons = document.getElementById(this.actionChunkId).querySelectorAll('.sui-action-bar-btn-group a.sui-panel-btn');
      actionButtons.forEach(actionButton => {
        if (
          this.gameState.chargeCalculator.isChargeLevelSufficient(charge, parseInt(actionButton.getAttribute('data-action-charge')))
          && actionButton.classList.contains('sui-mod-disabled')
        ) {
          const isActive = parseInt(actionButton.getAttribute('data-active-defense') || 0);
          if (isActive) {
            actionButton.classList.add('sui-mod-active-defense');
          } else {
            actionButton.classList.add('sui-mod-default');
          }
          actionButton.classList.remove('sui-mod-disabled');
        }
      });
    }
  }

  initPageCode() {
    window.addEventListener(EVENTS.CHARGE_LEVEL_CHANGED, function (event) {
      if (event.playerId === this.gameState.getPlayerIdByType(this.playerType)) {
        this.renderChargeLevel(event.chargeLevel);
      }

      if (this.selectedStruct && !this.selectedStruct.isOnline()) {
        const panelSwitchElm = document.getElementById(this.panelSwitchId);

        if (panelSwitchElm && panelSwitchElm.dataset.state === 'disabled') {
          const structType = this.gameState.structTypes.getStructTypeById(this.selectedStruct.type);
          const panelSwitchState = this.getPanelSwitchState(this.selectedStruct, structType);

          if (panelSwitchState.canToggle) {
            this.showStructActionBar(this.selectedStruct);
          }
        }

      }

      this.updateActionButtons(event);

    }.bind(this));

    document.getElementById(this.playerChunkPortraitId).addEventListener('click', this.profileClickHandler.bind(this));

    // The portrait is first rendered before the key player is loaded, so refresh
    // it once the player's data (and pfp) becomes available or changes.
    window.addEventListener(EVENTS.RENDER_PLAYER_PFP, (event) => {
      if (event.playerType === this.playerType) {
        this.renderPortraitImage();
      }
    });

    // Listen for task worker changes to update progress bar
    window.addEventListener(EVENTS.TASK_WORKER_CHANGED, (event) => {
      if (!this.getSelectedStructId() || event.state.object_id !== this.getSelectedStructId()) {
        return;
      }
      if (event.state.task_type === TASK_TYPES.BUILD) {
        this.updateProgressBar(event.state.getPercentCompleteEstimate());
      } else if (event.state.task_type === TASK_TYPES.MINE || event.state.task_type === TASK_TYPES.REFINE) {
        const estInMS = event.state.getTimeRemainingEstimate();
        const estFormatted = this.numberFormatter.formatMilliseconds(estInMS);
        this.updateInProgressValue(estFormatted);
      }
    });

    window.addEventListener(EVENTS.PRODUCTION_CHANGED, () => {
      const structType = this.selectedStruct
        ? this.gameState.structTypes.getStructTypeById(this.selectedStruct.type)
        : null;
      if (structType && this.selectedStruct.isBuilt() && this.getProductionCategory(this.selectedStruct, structType)) {
        window.dispatchEvent(new RefreshActionBarEvent());
      }
    });

    // The ore counts only exist while an extractor or refinery is selected, and
    // every selection draws them afresh, so they are looked up as they change.
    window.addEventListener(EVENTS.UNDISCOVERED_ORE_COUNT_CHANGED, (event) => {
      if (event.playerType === this.playerType) {
        this.updatePropertyIconValue(
          this.undiscoveredOreContainerId,
          'undiscoveredOre',
          this.gameState.keyPlayers[this.playerType].planet?.undiscovered_ore
        );
      }
    });

    window.addEventListener(EVENTS.ORE_COUNT_CHANGED, (event) => {
      if (event.playerType === this.playerType) {
        this.updatePropertyIconValue(
          this.oreReadyContainerId,
          'oreReady',
          this.gameState.keyPlayers[this.playerType].player?.ore
        );
      }
    });
  }

  /**
   * Update a property icon's value without re-rendering the entire action bar.
   *
   * @param {string} valueContainerId
   * @param {string} datasetKey The icon's data attribute its cheatsheet reads the value from.
   * @param {number|string} value
   */
  updatePropertyIconValue(valueContainerId, datasetKey, value) {
    const valueContainer = document.getElementById(valueContainerId);
    if (!valueContainer) {
      return;
    }

    valueContainer.innerHTML = value;

    const icon = valueContainer.closest('[data-sui-cheatsheet]');
    if (icon) {
      icon.dataset[datasetKey] = value;
    }
  }

  /**
   * Update the progress bar contents without re-rendering the entire action bar.
   *
   * @param {number} percentageToComplete
   */
  updateProgressBar(percentageToComplete) {
    const progressBarWrapper = document.getElementById(this.progressBarId);
    if (progressBarWrapper) {
      progressBarWrapper.innerHTML = this.renderProgressBar(percentageToComplete);
    }
  }

  /**
   * Update the in progress time estimate without re-rendering the entire action bar.
   *
   * @param {string} value
   */
  updateInProgressValue(value) {
    const inProgressValueContainer = document.getElementById(this.inProgressValueContainerId);
    if (inProgressValueContainer) {
      inProgressValueContainer.innerHTML = value;
    }
  }

  renderChargeLevel(level) {
    const battery = document.getElementById(this.playerChunkBatteryId);
    const batteryChunks = battery.children;

    for (let i = 0; i < batteryChunks.length; i++) {
      if (i + 1 > level) {
        batteryChunks[i].classList.remove(this.batteryfilledClass);
      } else {
        batteryChunks[i].classList.add(this.batteryfilledClass);
      }
    }
  }

  /**
   * @return {PfpClientRenderAttributes|null}
   */
  getCurrentPfpAttributes() {
    const keyPlayer = this.gameState.keyPlayers[this.playerType];
    return keyPlayer && keyPlayer.player
      ? keyPlayer.player.pfp_client_render_attributes
      : null;
  }

  /**
   * Renders the portrait image layers for the current key player and records
   * the rendered pfp signature so redundant re-renders can be skipped.
   *
   * @return {string}
   */
  renderPortraitImageHTML() {
    const pfpAttributes = this.getCurrentPfpAttributes();
    this.renderedPfpSignature = pfpAttributes ? JSON.stringify(pfpAttributes) : null;
    return new PfpViewerComponent(pfpAttributes).renderHTML();
  }

  /**
   * Updates the portrait image in place when the key player's pfp changes.
   * Skips the DOM write when the pfp has not changed to avoid flicker.
   */
  renderPortraitImage() {
    const pfpAttributes = this.getCurrentPfpAttributes();
    const signature = pfpAttributes ? JSON.stringify(pfpAttributes) : null;

    if (signature === this.renderedPfpSignature) {
      return;
    }

    const portraitImage = document.getElementById(this.playerChunkPortraitImageId);
    if (portraitImage) {
      portraitImage.innerHTML = new PfpViewerComponent(pfpAttributes).renderHTML();
      this.renderedPfpSignature = signature;
    }
  }

  renderPortraitChunkHTML() {
    const hoverIcon = this.playerType === PLAYER_TYPES.PLAYER ? 'icon-menu' : 'icon-info';
    return `
      <div id="${this.playerChunkId}" class="sui-panel-chunk">
  
        <div class="sui-screen">
          <a id="${this.playerChunkPortraitId}" href="javascript: void(0)" class="sui-screen-portrait">
            <div id="${this.playerChunkPortraitImageId}" class="sui-screen-portrait-image">${this.renderPortraitImageHTML()}</div>
            <i class="sui-icon-md ${hoverIcon}"></i>
          </a>
        </div>
        <div class="sui-screen">
          <div id="${this.playerChunkBatteryId}" class="sui-screen-battery">
            <div class="sui-battery-chunk"></div>
            <div class="sui-battery-chunk"></div>
            <div class="sui-battery-chunk"></div>
            <div class="sui-battery-chunk"></div>
            <div class="sui-battery-chunk"></div>
          </div>
        </div>

      </div>
    `;
  }

  showActionChunk() {
    document.getElementById(this.connectorId).classList.remove('hidden');
    document.getElementById(this.actionChunkId).classList.remove('hidden');
  }

  hideActionChunk() {
    document.getElementById(this.connectorId).classList.add('hidden');
    document.getElementById(this.actionChunkId).classList.add('hidden');
  }

  /**
   *
   * @param {string} tileType see MAP_TILE_TYPES
   * @return {string} icon class
   */
  getPropertyIconForTileType(tileType) {
    if (
      this.align === 'right'
      && (
        tileType === MAP_TILE_TYPES.COMMAND
        || tileType === MAP_TILE_TYPES.PLANETARY_SLOT
        || tileType === MAP_TILE_TYPES.FLEET
      )
    ) {
      return MAP_TILE_TYPE_ICONS.ENEMY_TERRITORY;
    }

    return MAP_TILE_TYPE_ICONS[tileType];
  }

  /**
   * Renders the progress bar chunks HTML without the wrapper.
   *
   * @param {number} percentageToComplete - A number from 0 to 1 representing completion percentage
   * @return {string} HTML for the progress bar chunks
   */
  renderProgressBar(percentageToComplete) {
    const totalChunks = 10;
    const filledChunks = Math.floor(percentageToComplete * totalChunks);

    let chunksHTML = '';
    for (let i = 0; i < totalChunks; i++) {
      const filledClass = i < filledChunks ? ' sui-mod-filled' : '';
      chunksHTML += `<div class="sui-action-bar-progress-bar-chunk${filledClass}"></div>`;
    }

    return `
      <div class="sui-action-bar-progress-bar">
        ${chunksHTML}
      </div>
    `;
  }

  /**
   * @param {string} tileType
   * @param {string} ambitOrTileLabel
   * @param {string} side right or left
   * @param {number|null} slot
   * @param {string|null} structId - ID of struct occupying the tile, null if empty
   */
  showActionBarFor(
    tileType,
    ambitOrTileLabel,
    side,
    slot = null,
    structId = null
  ) {
    if (side === 'left' && this.gameState.actionBarLock.isLocked()) {
      this.showExecutingActionBar();
      return;
    }

    const struct = this.structManager.getStructById(structId);

    // If the struct is building, show the building action bar
    if (struct && !struct.isBuilt()) {
      this.showBuildingActionBar(struct);
      return;
    }

    // If the struct is built, show the built struct action bar
    if (struct && struct.isBuilt()) {
      this.showStructActionBar(struct);
      return;
    }

    // Check if there's a pending build at this position
    const playerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
    const pendingBuild = this.gameState.getPendingBuild(tileType, ambitOrTileLabel, slot, playerId);

    if (pendingBuild) {
      this.showPendingBuildActionBar(pendingBuild.structType);
    } else {
      this.showEmptyTileActionBar(tileType, ambitOrTileLabel, side, slot);
    }
  }

  showExecutingActionBar() {
    document.getElementById(this.actionChunkId).innerHTML = `
      <div class="sui-screen sui-screen-full-width">
        <div id="${this.headerScreenId}" class="sui-screen-info">Executing</div>
      </div>

      <div class="sui-action-bar-bottom-row">

        <div id="${this.propertiesScreenId}" class="sui-screen">
          <div class="sui-screen-properties">
            <div id="${this.progressBarId}" class="sui-action-bar-progress-bar-wrapper">
              <div class="sui-action-bar-progress-bar sui-mod-animated"></div>
            </div>
          </div>
        </div>

      </div>
    `;

    this.showActionChunk();
  }

  /**
   * Shows the action bar for a pending build (before struct ID is known).
   *
   * @param {StructType} structType
   */
  showPendingBuildActionBar(structType) {
    // Clear current building struct ID (pending builds don't have one yet)
    this.selectedStruct = null;

    const header = structType.class_abbreviation;

    // Pending builds start at 0% progress
    const percentageToComplete = 0;

    const cancelBtnId = `${this.playerType}-action-bar-cancel-btn`;

    const cancelBtn = `
      <div class="sui-action-bar-btn-group">
        <a 
          id="${cancelBtnId}"
          href="javascript: void(0)"
          class="sui-panel-btn sui-mod-disabled"
        >
          <i class="sui-icon-md icon-close"></i>
        </a>
      </div>
    `;

    document.getElementById(this.actionChunkId).innerHTML = `
      <div class="sui-screen sui-screen-full-width">
        <div id="${this.headerScreenId}" class="sui-screen-info">${header}</div>
      </div>

      <div class="sui-action-bar-bottom-row">

        <div id="${this.propertiesScreenId}" class="sui-screen">
          <div class="sui-screen-properties">
            <div id="${this.progressBarId}" class="sui-action-bar-progress-bar-wrapper">
              ${this.renderProgressBar(percentageToComplete)}
            </div>
          </div>
        </div>

        ${cancelBtn}

      </div>
    `;

    this.showActionChunk();
  }

  /**
   * @param {string} tileType
   * @param {string} ambitOrTileLabel
   * @param {string} side right or left
   * @param {number|null} slot
   */
  showEmptyTileActionBar(
    tileType,
    ambitOrTileLabel,
    side,
    slot = null,
  ) {
    // Clear current building struct ID
    this.selectedStruct = null;

    const header = ambitOrTileLabel.toUpperCase();

    const propertyIcon = this.getPropertyIconForTileType(tileType);
    const propertyIconLinkId = `${this.playerType}-action-bar-property-tile-type`;

    const hasDeployButton = tileType === MAP_TILE_TYPES.PLANETARY_SLOT
      || tileType === MAP_TILE_TYPES.FLEET
      || tileType === MAP_TILE_TYPES.COMMAND;
    let deployBtn = '';
    const deployBtnId = `${this.playerType}-action-bar-deploy-btn`;
    let attachDeployBtnHandler = () => {};
    let btnTypeClass = 'sui-mod-disabled';

    if (hasDeployButton) {
      // Only enable deploy button if:
      // 1. It's on the left side (player's side)
      // 2. The map is the alpha base map
      // TODO 3. The player's command ship is on the alpha base
      if (
        side === 'left'
        && !this.gameState.spectatorMode
        && this.gameState.activeMapContainerId === MAP_CONTAINER_IDS.ALPHA_BASE
      ) {
        btnTypeClass = 'sui-mod-default';
        attachDeployBtnHandler = () => {
          document.getElementById(deployBtnId).addEventListener('click', function () {
            const deployOffcanvas = new DeployOffcanvas(
              this.gameState,
              this.signingClientManager,
              this.structManager,
              tileType,
              ambitOrTileLabel,
              slot
            );
            deployOffcanvas.render();
          }.bind(this));
        };
      }

      deployBtn = `
        <div class="sui-action-bar-btn-group">
          <a 
            id="${deployBtnId}"
            href="javascript: void(0)"
            class="sui-panel-btn ${btnTypeClass}"
            title="Deploy"
            data-sui-cheatsheet="deploy"
          >
            <i class="sui-icon-md icon-deploy"></i>
          </a>
        </div>
      `;
    }

    document.getElementById(this.actionChunkId).innerHTML = `
      <div class="sui-screen sui-screen-full-width">
        <div id="${this.headerScreenId}" class="sui-screen-info">${header}</div>
      </div>

      <div class="sui-action-bar-bottom-row">

        <div id="${this.propertiesScreenId}" class="sui-screen">
          <div class="sui-screen-properties">
            <a id="${propertyIconLinkId}" href="javascript: void(0)" data-sui-cheatsheet="${propertyIcon}">
              <i class="sui-icon-md ${propertyIcon}"></i>
            </a>
          </div>
        </div>

        ${deployBtn}

      </div>
    `;

    attachDeployBtnHandler();

    this.showActionChunk();
  }

  /**
   * Shows the action bar for a struct that is currently being built.
   *
   * @param {Struct} struct
   */
  showBuildingActionBar(struct) {
    // Store current building struct ID for progress bar updates
    this.selectedStruct = struct;

    const structType = this.gameState.structTypes.getStructTypeById(struct.type);
    const header = structType.class_abbreviation;

    // Get the build progress
    let percentageToComplete = 0;

    const buildProcess = this.taskManager.getBuildProcessByStructId(struct.id);
    if (buildProcess) {
      percentageToComplete = this.taskManager.getProcessPercentCompleteEstimate(buildProcess.state.getPID());
      console.log(`Build progress: ${percentageToComplete}`);
    }

    const cancelBtnId = `${this.playerType}-action-bar-cancel-btn`;

    // Only the owning player can cancel a build in progress, and only once: the
    // chain holds the slot of a cancelled one for a while.
    const isOwnedByPlayer = !this.gameState.spectatorMode
      && struct.owner === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;

    const cancelBtn = isOwnedByPlayer
      ? `
        <div class="sui-action-bar-btn-group">
          <a 
            id="${cancelBtnId}"
            href="javascript: void(0)"
            class="sui-panel-btn ${struct.isDestroyed() ? 'sui-mod-disabled' : 'sui-mod-default'}"
          >
            <i class="sui-icon-md icon-close"></i>
          </a>
        </div>
      `
      : '' ;

    const propertyIconLinkId = `${this.playerType}-action-bar-property-tile-type`;

    document.getElementById(this.actionChunkId).innerHTML = `
      <div class="sui-screen sui-screen-full-width">
        <div id="${this.headerScreenId}" class="sui-screen-info">${header}</div>
      </div>

      <div class="sui-action-bar-bottom-row">

        <div id="${this.propertiesScreenId}" class="sui-screen">
          <div class="sui-screen-properties">
           ${ isOwnedByPlayer
              ? `
                <div id="${this.progressBarId}" class="sui-action-bar-progress-bar-wrapper">
                  ${this.renderProgressBar(percentageToComplete)}
                </div>
              `
              : `
                <a id="${propertyIconLinkId}" href="javascript: void(0)" data-sui-cheatsheet="enemy-struct-deploying">
                  <i class="sui-icon-md icon-wreckage"></i>
                </a>
              `
            }
          </div>
        </div>

        ${cancelBtn}

      </div>
    `;

    if (isOwnedByPlayer) {
      document.getElementById(cancelBtnId).addEventListener('click', function () {
        this.structManager.cancelStructBuild(struct);
      }.bind(this));
    }

    this.showActionChunk();
  }

  /**
   * The daily work of the player's own extractor or refinery. The tutorial's
   * simulated session has no daily steps, and neither does a wreck.
   *
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {string|null} see ORE_TASK_TYPES
   */
  getProductionCategory(struct, structType) {
    if (
      this.gameState.spectatorMode
      || !this.gameState.persistenceEnabled
      || struct.owner !== this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id
      || struct.isDestroyed()
    ) {
      return null;
    }
    if (structType.hasPlanetaryMining()) {
      return TASK_TYPES.MINE;
    }
    return structType.hasPlanetaryRefinery() ? TASK_TYPES.REFINE : null;
  }

  /**
   * @param {Struct} struct
   * @return {Production|null}
   */
  getProduction(struct) {
    return this.gameState.production.find(production => production.struct_id === struct.id) ?? null;
  }

  /**
   * Determines the panel switch state based on struct online status and player charge.
   *
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {{image: string, state: string, canToggle: boolean}}
   */
  getPanelSwitchState(struct, structType) {
    if (this.isActionAvailable(struct, 0, true, false)) {
      return {
        image: '/img/sui/panel/panel-switch-on.png',
        state: 'on',
        canToggle: true
      };
    }

    // Extractors and refineries stay disabled for the rest of the day after a step.
    const isBlocked = !struct.isOnline()
      && !!this.getProductionCategory(struct, structType)
      && !!this.getProduction(struct)?.activation_blocker;

    if (!isBlocked && this.canActivate(struct, structType)) {
      return {
        image: '/img/sui/panel/panel-switch-off.png',
        state: 'off',
        canToggle: true
      };
    }

    return {
      image: '/img/sui/panel/panel-switch-disabled.png',
      state: 'disabled',
      canToggle: false
    };
  }

  /**
   * Handles panel switch click to toggle struct online/offline state.
   *
   * @param {Struct} struct
   * @param {StructType} structType
   */
  handlePanelSwitchClick(struct, structType) {
    this.releaseConflictingAction([STRUCT_ACTIONS.ACTIVATE, STRUCT_ACTIONS.DEACTIVATE]);

    if (this.isActionAvailable(struct, 0, true, false)) {
      // Turn off: deactivate the struct
      this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.DEACTIVATE);
      this.gameState.actionBarLock.run(
        () => this.signingClientManager.queueMsgStructDeactivate(struct.id),
        () => {
          struct.removeStatusFlag(STRUCT_STATUS_FLAGS.ONLINE);
          this.showStructActionBar(struct);
          window.dispatchEvent(new ShowStructStillEvent(this.gameState.getActiveMapId(), struct.id));
        }
      );
    } else {
      this.activateStruct(struct, structType);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {boolean} whether there is the charge to turn the struct on and the energy to run it
   */
  canActivate(struct, structType) {
    return this.isActionAvailable(struct, structType.activate_charge, false, false)
      && this.structManager.hasEnergyToActivate(structType);
  }

  /**
   * Turns the struct on, if it can be.
   *
   * @param {Struct} struct
   * @param {StructType} structType
   */
  activateStruct(struct, structType) {
    if (!this.canActivate(struct, structType)) {
      return;
    }

    this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.ACTIVATE);
    this.gameState.actionBarLock.setActionSourceStruct(struct);
    this.gameState.actionBarLock.run(
      () => this.signingClientManager.queueMsgStructActivate(struct.id, structType.activate_charge),
      () => {
        struct.addStatusFlag(STRUCT_STATUS_FLAGS.ONLINE);
        this.showStructActionBar(struct);
        window.dispatchEvent(new ShowStructStillEvent(this.gameState.getActiveMapId(), struct.id));
      }
    );
  }

  /**
   * Shows the action bar for a built (completed) struct.
   *
   * @param {Struct} struct
   */
  showStructActionBar(struct) {
    this.selectedStruct = struct;

    const structType = this.gameState.structTypes.getStructTypeById(struct.type);
    const header = structType.class_abbreviation;

    const isOnline = struct.isOnline();

    // Determine panel switch state
    const panelSwitchState = this.getPanelSwitchState(struct, structType);
    const panelSwitchCursor = panelSwitchState.canToggle ? 'pointer' : 'not-allowed';

    // Build list of property icons based on struct type capabilities and online state
    let propertyIcons;
    if (isOnline && this.isKeyPlayerOverloaded(this.playerType)) {
      propertyIcons = `
        <a href="javascript: void(0)" data-sui-cheatsheet="icon-disabled">
          <i class="sui-icon-md icon-disabled"></i>
        </a>
      `;
    } else if (isOnline || this.getProductionCategory(struct, structType)) {
      propertyIcons = this.buildStructPropertyIcons(struct, structType);
    } else {
      // Show unpowered icon when offline
      propertyIcons = `
        <a href="javascript: void(0)" data-sui-cheatsheet="icon-unpowered">
          <i class="sui-icon-md icon-unpowered"></i>
        </a>
      `;
    }

    // Build action buttons based on struct type capabilities
    const actionButtons = this.buildStructActionButtons(struct, structType);

    document.getElementById(this.actionChunkId).innerHTML = `
      <div class="sui-screen sui-screen-full-width">
        <div id="${this.headerScreenId}" class="sui-screen-info">${header}</div>
      </div>

      <div class="sui-action-bar-bottom-row">
      
        <div class="sui-action-bar-panel-switch-group">
          <img 
            id="${this.panelSwitchId}" 
            src="${panelSwitchState.image}" 
            alt="panel switch" 
            data-state="${panelSwitchState.state}"
            style="height: 48px; cursor: ${panelSwitchCursor}"
          >
        </div>

        <div id="${this.propertiesScreenId}" class="sui-screen">
          <div class="sui-screen-properties">
            ${propertyIcons}
          </div>
        </div>

        ${
          actionButtons
            ? `
              <div class="sui-action-bar-btn-group">
                ${actionButtons}
              </div>
            `
            : ''
        }

      </div>
    `;

    // Attach panel switch handler if it can be toggled
    if (panelSwitchState.canToggle) {
      document.getElementById(this.panelSwitchId).addEventListener('click', () => {
        this.handlePanelSwitchClick(struct, structType);
      });
    }

    // Attach action button handlers (only functional when online)
    if (isOnline) {
      this.attachStructActionButtonHandlers(struct, structType);
    }
    this.attachProductionButtonHandler(struct, structType);

    this.showActionChunk();
  }

  /**
   * @param {string} iconClass
   * @param {string} selectedProperty
   * @param {string} structTypeId
   * @return {string}
   */
  structPropertyIconHtml(iconClass, selectedProperty, structTypeId) {
    return `
      <a href="javascript: void(0)" data-sui-cheatsheet="${structTypeId}" data-selected-property="${selectedProperty}">
        <i class="sui-icon-md ${iconClass}"></i>
      </a>
    `;
  }

  /**
   * @return {string}
   */
  buildRaidedPropertyIcon() {
    return `
      <a href="javascript: void(0)" data-sui-cheatsheet="icon-attention-12">
        <i class="sui-icon-md icon-attention-12"></i>
      </a>
    `;
  }

  /**
   * What a struct's daily step is waiting for: a raid to end, the current step
   * to be solved, or the next Daily Reset.
   *
   * @param {Struct} struct
   * @param {string} activeCheatsheet
   * @return {string[]}
   */
  buildProductionPropertyIcons(struct, activeCheatsheet) {
    if (this.structManager.isOreWorkHaltedByRaid(struct)) {
      return [this.buildRaidedPropertyIcon()];
    }

    if (this.getProduction(struct)?.solved_today) {
      return [`
        <a href="javascript: void(0)" data-sui-cheatsheet="production-cooldown">
          <i class="sui-icon-md icon-in-progress"></i>
        </a>
      `];
    }

    if (!struct.isOnline()) {
      return [];
    }

    const estInMS = this.taskManager.getProcessTimeRemainingEstimate(this.getSelectedStructId());
    const estFormatted = this.numberFormatter.formatMilliseconds(estInMS);

    return [`
      <a href="javascript: void(0)" data-sui-cheatsheet="${activeCheatsheet}" data-est-time="${estFormatted}">
        <i class="sui-icon-md icon-in-progress"></i><span id="${this.inProgressValueContainerId}" class="sui-icon-value">${estFormatted}</span>
      </a>
    `];
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {string[]}
   */
  buildExtractorPropertyIcons(struct, structType) {
    if (!structType.hasPlanetaryMining()) {
      return [];
    }

    const icons = [];

    icons.push(`
      <a href="javascript: void(0)" data-sui-cheatsheet="icon-undiscovered-ore" data-undiscovered-ore="${this.gameState.keyPlayers[this.playerType].planet.undiscovered_ore}">
        <i class="sui-icon-md icon-undiscovered-ore2"></i><span id="${this.undiscoveredOreContainerId}" class="sui-icon-value">${this.gameState.keyPlayers[this.playerType].planet.undiscovered_ore}</span>
      </a> 
    `);

    return icons.concat(this.buildProductionPropertyIcons(struct, 'extractor-active'));
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {string[]}
   */
  buildRefineryPropertyIcons(struct, structType) {
    if (!structType.hasPlanetaryRefinery()) {
      return [];
    }

    const icons = [];

    icons.push(`
      <a href="javascript: void(0)" data-sui-cheatsheet="icon-ore-ready" data-ore-ready="${this.gameState.keyPlayers[this.playerType].player.ore}">
        <i class="sui-icon-md icon-ore-ready2"></i><span id="${this.oreReadyContainerId}" class="sui-icon-value">${this.gameState.keyPlayers[this.playerType].player.ore}</span>
      </a> 
    `);

    return icons.concat(this.buildProductionPropertyIcons(struct, 'refinery-active'));
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {string[]}
   */
  buildPowerGeneratorPropertyIcons(struct, structType) {
    if (!structType.hasPowerGeneration() || !struct.isOnline()) {
      return [];
    }

    const icons = [];

    if (struct.isOnline()) {
      const icon = struct.fuel < 1 ? 'icon-attention' : 'icon-refine';
      icons.push(`
        <a href="javascript: void(0)" data-sui-cheatsheet="${icon}" data-fuel="${struct.fuel ?? ''}" data-energy="${struct.generator_power ?? ''}">
          <i class="sui-icon-md ${icon}"></i><span class="sui-icon-value">${struct.fuel ?? ''}</span>
        </a> 
      `);
    }

    return icons;
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {string}
   */
  buildStructPropertyIcons(struct, structType) {
    const standardPropsMap = {
      'hasPassiveWeaponry': 'passive_weaponry',
      'hasUnitDefenses': 'unit_defenses',
      'hasOreReserveDefenses': 'ore_reserve_defenses',
      'hasPlanetaryDefenses': 'planetary_defenses',
    };
    let icons = [];

    Object.keys(standardPropsMap).forEach((hasEquipmentFn) => {
      if (structType[hasEquipmentFn]()) {
        const prop = standardPropsMap[hasEquipmentFn];
        const equipmentType = structType[prop];
        const iconClass = STRUCT_EQUIPMENT_ICON_MAP[equipmentType];
        if (!iconClass) {
          console.log(`Missing icon for equipment type: ${hasEquipmentFn}`)
        }
        icons.push(this.structPropertyIconHtml(iconClass, prop, structType.type));
      }
    });

    icons = icons.concat(this.buildExtractorPropertyIcons(struct, structType));
    icons = icons.concat(this.buildRefineryPropertyIcons(struct, structType));
    icons = icons.concat(this.buildPowerGeneratorPropertyIcons(struct, structType));

    return icons.join('');
  }

  /**
   * @return {string}
   */
  getActionBtnIdPrefix() {
    return `${this.playerType}-action-bar`;
  }

  /**
   * @param {Struct} struct
   * @param {number} actionCharge
   * @param {boolean} isOnlineAction
   * @param {boolean} requiresPower whether or not the action requires power
   * @return {boolean}
   */
  isActionAvailable(struct, actionCharge = 0, isOnlineAction = true, requiresPower = true) {
    // A spectator is watching other players' structs: every action shows, greyed out.
    return !this.gameState.spectatorMode
      // A wreck keeps its built flag, and is offline like a struct that can be turned on.
      && !struct.isDestroyed()
      && (struct.isOnline() === isOnlineAction)
      && !this.gameState.actionBarLock.isLocked()
      && struct.owner === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id
      && (!requiresPower || !this.isKeyPlayerOverloaded(PLAYER_TYPES.PLAYER))
      && (!actionCharge || this.gameState.chargeCalculator.isChargeLevelSufficient(
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].getCharge(this.gameState.currentBlockHeight),
        actionCharge
      ));
  }

  /**
   * The action buttons that stay pressed while the player picks a target on
   * the map, keyed by the action each one holds on the action bar lock.
   *
   * @return {Object<string, {btnId: string, activeClass: string, prompt: string, buildClearTargetsEvent: function(string): CustomEvent}>}
   */
  getTargetSelectionButtons() {
    const prefix = this.getActionBtnIdPrefix();

    return {
      [STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON]: {
        btnId: `${prefix}-primary-weapon-btn`,
        activeClass: 'sui-mod-active-offense',
        prompt: 'Select Target',
        buildClearTargetsEvent: (mapId) => new ClearAttackTargetsEvent(mapId)
      },
      [STRUCT_ACTIONS.ATTACK_SECONDARY_WEAPON]: {
        btnId: `${prefix}-secondary-weapon-btn`,
        activeClass: 'sui-mod-active-offense',
        prompt: 'Select Target',
        buildClearTargetsEvent: (mapId) => new ClearAttackTargetsEvent(mapId)
      },
      [STRUCT_ACTIONS.MOVE]: {
        btnId: `${prefix}-move-btn`,
        activeClass: 'sui-mod-active-defense',
        prompt: 'Select Tile',
        buildClearTargetsEvent: (mapId) => new ClearMoveTargetsEvent(mapId)
      },
      [STRUCT_ACTIONS.DEFENSE_SET]: {
        btnId: `${prefix}-defend-btn`,
        activeClass: 'sui-mod-active-defense',
        prompt: 'Select Struct',
        buildClearTargetsEvent: (mapId) => new ClearDefendTargetsEvent(mapId)
      }
    };
  }

  /**
   * Turns the header over to the prompt for an action that waits on a map
   * click, so the header names what the player is being asked to pick.
   *
   * @param {string} action see STRUCT_ACTIONS
   */
  showTargetSelectionPrompt(action) {
    const headerScreen = document.getElementById(this.headerScreenId);
    const selectionButton = this.getTargetSelectionButtons()[action];

    if (!headerScreen || !selectionButton) {
      return;
    }

    headerScreen.innerHTML = selectionButton.prompt;
    headerScreen.classList.add('sui-mod-inverted');
  }

  /**
   * Returns the header to the selected struct's abbreviation.
   *
   * Committing an action re-renders the bar into its executing state and
   * clicking away re-renders it for the newly selected tile, but abandoning a
   * selection leaves the bar standing, so the prompt has to be taken down by
   * hand.
   */
  clearTargetSelectionPrompt() {
    const headerScreen = document.getElementById(this.headerScreenId);

    if (!headerScreen || !this.selectedStruct) {
      return;
    }

    headerScreen.innerHTML = this.gameState.structTypes
      .getStructTypeById(this.selectedStruct.type)
      .class_abbreviation;
    headerScreen.classList.remove('sui-mod-inverted');
  }

  /**
   * Releases the button holding an unrelated action on the action bar lock, so
   * that pressing one action button never leaves another pressed with its
   * targets still marked on the map.
   *
   * A locked action is already on its way to the chain and is nobody's to
   * abandon: it is settled by the listener that confirms it. Only an action
   * still waiting on a map click is released here.
   *
   * @param {string[]} ownActions the actions the clicked button sets, which
   * the button handles itself rather than releasing
   */
  releaseConflictingAction(ownActions = []) {
    const currentAction = this.gameState.actionBarLock.getCurrentAction();

    if (
      this.gameState.actionBarLock.isLocked()
      || !currentAction
      || ownActions.includes(currentAction)
    ) {
      return;
    }

    const pressedButton = this.getTargetSelectionButtons()[currentAction];

    if (!pressedButton) {
      return;
    }

    this.gameState.actionBarLock.clear(false);
    this.clearTargetSelectionPrompt();

    const btn = document.getElementById(pressedButton.btnId);
    if (btn) {
      if (btn.hasAttribute('data-active-defense')) {
        btn.setAttribute('data-active-defense', '0');
      }
      btn.classList.remove(pressedButton.activeClass);
      btn.classList.add('sui-mod-default');
    }

    window.dispatchEvent(pressedButton.buildClearTargetsEvent(this.gameState.getActiveMapId()));
  }

  /**
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildPrimaryWeaponActionButton(buttons, struct, structType) {
    if (structType.hasPrimaryWeapon()) {
      const iconClass = structType.primary_weapon_control === 'guided'
        ? 'icon-smart-weapon'
        : 'icon-ballistic-weapon';
      const btnClass = this.isActionAvailable(struct, structType.primary_weapon_charge)
        ? 'sui-mod-default'
        : 'sui-mod-disabled';
      buttons.push(`
        <a 
          id="${this.getActionBtnIdPrefix()}-primary-weapon-btn"
          href="javascript: void(0)"
          class="sui-panel-btn ${btnClass}"
          title="${structType.primary_weapon_label || 'Primary Weapon'}"
          data-sui-cheatsheet="${structType.type}"
          data-selected-property="primary_weapon"
          data-action-charge="${structType.primary_weapon_charge}"
        >
          <i class="sui-icon-md ${iconClass}"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachPrimaryWeaponButtonHandler(struct, structType) {
    if (structType.hasPrimaryWeapon()) {
      const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-primary-weapon-btn`);
      if (btn) {
        btn.addEventListener('click', () => {
          if (!this.isActionAvailable(struct, structType.primary_weapon_charge)) {
            return;
          }

          const currentAction = this.gameState.actionBarLock.getCurrentAction();

          if (currentAction === STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON) {
            // Already in primary weapon mode - cancel
            this.gameState.actionBarLock.clear(false);
            this.clearTargetSelectionPrompt();
            btn.classList.remove('sui-mod-active-offense');
            btn.classList.add('sui-mod-default');
            window.dispatchEvent(new ClearAttackTargetsEvent(this.gameState.getActiveMapId()));
          } else {
            this.releaseConflictingAction([STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON]);

            // Activate primary weapon mode
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON);
            this.gameState.actionBarLock.setActionSourceStruct(struct);
            this.showTargetSelectionPrompt(STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON);
            btn.classList.remove('sui-mod-default');
            btn.classList.add('sui-mod-active-offense');
            window.dispatchEvent(new ShowAttackTargetsEvent(
              this.gameState.getActiveMapId(),
              structType.primary_weapon_ambits_array
            ));
          }
        });
      }
    }
  }

  /**
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildSecondaryWeaponActionButton(buttons, struct, structType) {
    if (structType.hasSecondaryWeapon()) {
      const iconClass = structType.secondary_weapon_control === 'guided'
        ? 'icon-smart-weapon'
        : 'icon-ballistic-weapon';
      const btnClass = this.isActionAvailable(struct, structType.secondary_weapon_charge)
        ? 'sui-mod-default'
        : 'sui-mod-disabled';
      buttons.push(`
        <a 
          id="${this.getActionBtnIdPrefix()}-secondary-weapon-btn"
          href="javascript: void(0)"
          class="sui-panel-btn ${btnClass}"
          title="${structType.secondary_weapon_label || 'Secondary Weapon'}"
          data-sui-cheatsheet="${structType.type}"
          data-selected-property="secondary_weapon"
          data-action-charge="${structType.secondary_weapon_charge}"
        >
          <i class="sui-icon-md ${iconClass}"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachSecondaryWeaponButtonHandler(struct, structType) {
    if (structType.hasSecondaryWeapon()) {
      const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-secondary-weapon-btn`);
      if (btn) {
        btn.addEventListener('click', () => {
          if (!this.isActionAvailable(struct, structType.secondary_weapon_charge)) {
            return;
          }

          const currentAction = this.gameState.actionBarLock.getCurrentAction();

          if (currentAction === STRUCT_ACTIONS.ATTACK_SECONDARY_WEAPON) {
            // Already in secondary weapon mode - cancel
            this.gameState.actionBarLock.clear(false);
            this.clearTargetSelectionPrompt();
            btn.classList.remove('sui-mod-active-offense');
            btn.classList.add('sui-mod-default');
            window.dispatchEvent(new ClearAttackTargetsEvent(this.gameState.getActiveMapId()));
          } else {
            this.releaseConflictingAction([STRUCT_ACTIONS.ATTACK_SECONDARY_WEAPON]);

            // Activate secondary weapon mode
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.ATTACK_SECONDARY_WEAPON);
            this.gameState.actionBarLock.setActionSourceStruct(struct);
            this.showTargetSelectionPrompt(STRUCT_ACTIONS.ATTACK_SECONDARY_WEAPON);
            btn.classList.remove('sui-mod-default');
            btn.classList.add('sui-mod-active-offense');
            window.dispatchEvent(new ShowAttackTargetsEvent(
              this.gameState.getActiveMapId(),
              structType.secondary_weapon_ambits_array
            ));
          }
        });
      }
    }
  }

  /**
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildStealthModeActionButton(buttons, struct, structType) {
    if (structType.stealth_systems) {
      let btnClass;
      if (!this.isActionAvailable(struct, structType.stealth_activate_charge)) {
        btnClass = 'sui-mod-disabled';
      } else if (struct.isHidden()) {
        btnClass = 'sui-mod-active-defense';
      } else {
        btnClass = 'sui-mod-default';
      }
      buttons.push(`
        <a 
          id="${this.getActionBtnIdPrefix()}-stealth-btn"
          href="javascript: void(0)"
          class="sui-panel-btn ${btnClass}"
          title="Stealth Mode"
          data-sui-cheatsheet="${structType.type}"
          data-selected-property="unit_defenses"
          data-action-charge="${structType.stealth_activate_charge}"
          data-active-defense="${struct.isHidden() ? 1 : 0}"
        >
          <i class="sui-icon-md icon-stealth"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachStealthModeButtonHandler(struct, structType) {
    if (structType.stealth_systems) {
      const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-stealth-btn`);
      if (btn) {
        btn.addEventListener('click', () => {
          if (!this.isActionAvailable(struct, structType.stealth_activate_charge)) {
            return;
          }

          this.releaseConflictingAction([STRUCT_ACTIONS.STEALTH_ACTIVATE, STRUCT_ACTIONS.STEALTH_DEACTIVATE]);

          if (struct.isHidden()) {
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.STEALTH_DEACTIVATE);
            // Deactivate stealth mode
            this.gameState.actionBarLock.run(
              () => this.signingClientManager.queueMsgStructStealthDeactivate(struct.id, structType.stealth_activate_charge),
              () => {
                struct.removeStatusFlag(STRUCT_STATUS_FLAGS.HIDDEN);
                // Update button to default state
                btn.setAttribute('data-active-defense', '0');
                btn.classList.remove('sui-mod-active-defense');
                btn.classList.add('sui-mod-default');
              }
            );
          } else {
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.STEALTH_ACTIVATE);
            // Activate stealth mode
            this.gameState.actionBarLock.run(
              () => this.signingClientManager.queueMsgStructStealthActivate(struct.id, structType.stealth_activate_charge),
              () => {
                struct.addStatusFlag(STRUCT_STATUS_FLAGS.HIDDEN);
                // Update button to active state
                btn.setAttribute('data-active-defense', '1');
                btn.classList.remove('sui-mod-default');
                btn.classList.add('sui-mod-active-defense');
              }
            );
          }
        });
      }
    }
  }

  /**
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildMoveActionButton(buttons, struct, structType) {
    if (structType.movable) {
      const btnClass = this.isActionAvailable(struct, structType.move_charge)
        ? 'sui-mod-default'
        : 'sui-mod-disabled';

      buttons.push(`
        <a 
          id="${this.getActionBtnIdPrefix()}-move-btn"
          href="javascript: void(0)"
          class="sui-panel-btn ${btnClass}"
          title="Move"
          data-sui-cheatsheet="${structType.type}"
          data-selected-property="movable"
          data-action-charge="${structType.move_charge}"
        >
          <i class="sui-icon-md icon-move"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachMoveButtonHandler(struct, structType) {
    if (structType.movable) {
      const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-move-btn`);
      if (btn) {
        btn.addEventListener('click', () => {
          if (!this.isActionAvailable(struct, structType.move_charge)) {
            return;
          }

          if (btn.classList.contains('sui-mod-active-defense')) {
            // Deactivate move mode
            this.gameState.actionBarLock.clear(false);
            this.clearTargetSelectionPrompt();
            btn.classList.remove('sui-mod-active-defense');
            btn.classList.add('sui-mod-default');

            // Clear move target indicators
            window.dispatchEvent(new ClearMoveTargetsEvent(this.gameState.getActiveMapId()));
          } else {
            this.releaseConflictingAction([STRUCT_ACTIONS.MOVE]);

            // Activate move mode
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.MOVE);
            this.gameState.actionBarLock.setActionSourceStruct(struct);
            this.showTargetSelectionPrompt(STRUCT_ACTIONS.MOVE);
            btn.classList.remove('sui-mod-default');
            btn.classList.add('sui-mod-active-defense');

            // Show move target indicators on empty command tiles
            window.dispatchEvent(new ShowMoveTargetsEvent(this.gameState.getActiveMapId()));
          }
        });
      }
    }
  }

  /**
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildDefendActionButton(buttons, struct, structType) {
    if (structType.category === STRUCT_CATEGORIES.FLEET) {
      let btnClass;
      if (!this.isActionAvailable(struct, structType.defend_change_charge)) {
        btnClass = 'sui-mod-disabled';
      } else if (struct.isDefending()) {
        btnClass = 'sui-mod-active-defense';
      } else {
        btnClass = 'sui-mod-default';
      }

      buttons.push(`
        <a 
          id="${this.getActionBtnIdPrefix()}-defend-btn"
          href="javascript: void(0)"
          class="sui-panel-btn ${btnClass}"
          title="Defend"
          data-sui-cheatsheet="${structType.type}"
          data-action-button="defend"
          data-action-charge="${structType.defend_change_charge}"
          data-active-defense="${struct.isDefending() ? 1 : 0}"
        >
          <i class="sui-icon-md icon-defend"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachDefendButtonHandler(struct, structType) {
    if (structType.category === STRUCT_CATEGORIES.FLEET) {
      const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-defend-btn`);
      if (btn) {
        btn.addEventListener('click', async () => {
          if (!this.isActionAvailable(struct, structType.defend_change_charge)) {
            return;
          }

          const currentAction = this.gameState.actionBarLock.getCurrentAction();

          this.releaseConflictingAction([STRUCT_ACTIONS.DEFENSE_SET, STRUCT_ACTIONS.DEFENSE_CLEAR]);

          if (struct.isDefending()) {
            // Struct is currently defending another struct - clicking clears the defense
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.DEFENSE_CLEAR);
            this.gameState.actionBarLock.setActionSourceStruct(struct);
            // Send defense clear message to chain
            await this.gameState.actionBarLock.run(
              () => this.signingClientManager.queueMsgStructDefenseClear(struct.id, structType.defend_change_charge),
              () => {
                btn.setAttribute('data-active-defense', '0');
                btn.classList.remove('sui-mod-active-defense');
                btn.classList.add('sui-mod-default');
              }
            );

          } else if (currentAction === STRUCT_ACTIONS.DEFENSE_SET) {
            // Already in defense selection mode - cancel it
            this.gameState.actionBarLock.clear(false);
            this.clearTargetSelectionPrompt();

            // Update button to default state
            btn.setAttribute('data-active-defense', '0');
            btn.classList.remove('sui-mod-active-defense');
            btn.classList.add('sui-mod-default');

            // Clear defend target indicators
            window.dispatchEvent(new ClearDefendTargetsEvent(this.gameState.getActiveMapId()));

          } else {
            // Activate defense selection mode
            this.gameState.actionBarLock.setCurrentAction(STRUCT_ACTIONS.DEFENSE_SET);
            this.gameState.actionBarLock.setActionSourceStruct(struct);
            this.showTargetSelectionPrompt(STRUCT_ACTIONS.DEFENSE_SET);

            // Update button to active state
            btn.setAttribute('data-active-defense', '1');
            btn.classList.remove('sui-mod-default');
            btn.classList.add('sui-mod-active-defense');

            // Mark enemy structs as invalid
            window.dispatchEvent(new ShowDefendTargetsEvent(this.gameState.getActiveMapId()));
          }
        });
      }
    }
  }

  /**
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildConsumeAlphaActionButton(buttons, struct, structType) {
    if (structType.hasPowerGeneration()) {
      const btnClass = this.isActionAvailable(struct)
        ? 'sui-mod-default'
        : 'sui-mod-disabled';
      buttons.push(`
        <a 
          id="${this.getActionBtnIdPrefix()}-consume-alpha-btn"
          href="javascript: void(0)"
          class="sui-panel-btn ${btnClass}"
          title="Consume Alpha"
          data-sui-cheatsheet="${structType.type}"
          data-selected-property="power_generation"
          data-action-charge="0"
        >
          <i class="sui-icon-md icon-send-alpha"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachConsumeAlphaButtonHandler(struct, structType) {
    if (structType.hasPowerGeneration()) {
      const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-consume-alpha-btn`);
      if (!btn) return;

      btn.addEventListener('click', () => {
        if (!this.isActionAvailable(struct)) return;

        this.releaseConflictingAction();

        const offcanvas = new ConsumeAlphaOffcanvas(
          this.gameState,
          this.alphaManager,
          struct,
          structType
        );
        offcanvas.render();
      });
    }
  }

  /**
   * The menu holds the daily steps, so unlike other abilities it opens while
   * the struct is off.
   *
   * @param {array} buttons
   * @param {Struct} struct
   * @param {StructType} structType
   */
  buildProductionActionButton(buttons, struct, structType) {
    const category = this.getProductionCategory(struct, structType);
    if (category) {
      const menu = PRODUCTION_MENUS[category];
      buttons.push(`
        <a
          id="${this.getActionBtnIdPrefix()}-production-btn"
          href="javascript: void(0)"
          class="sui-panel-btn sui-mod-default"
          title="${menu.action}"
          data-sui-cheatsheet="${menu.cheatsheet}"
        >
          <i class="sui-icon-md ${menu.icon}"></i>
        </a>
      `);
    }
  }

  /**
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachProductionButtonHandler(struct, structType) {
    const btn = document.getElementById(`${this.getActionBtnIdPrefix()}-production-btn`);
    const category = this.getProductionCategory(struct, structType);
    if (!btn || !category) {
      return;
    }

    btn.addEventListener('click', () => {
      this.releaseConflictingAction();

      const lock = this.gameState.actionBarLock;
      const getStruct = () => this.structManager.getStructById(struct.id);

      new ProductionOffcanvas(this.gameState, this.taskManager, struct.id, category, {
        getStruct,
        canActivate: () => this.canActivate(getStruct(), structType),
        isActivating: () => lock.isLocked()
          && lock.getCurrentAction() === STRUCT_ACTIONS.ACTIVATE
          && lock.getActionSourceStruct()?.id === struct.id,
        activate: () => this.activateStruct(getStruct(), structType),
      }).render();
    });
  }

  /**
   * Builds the HTML for struct action buttons based on struct type capabilities.
   *
   * @param {Struct} struct
   * @param {StructType} structType
   * @return {string} HTML for action buttons
   */
  buildStructActionButtons(struct, structType) {
    const buttons = [];

    this.buildPrimaryWeaponActionButton(buttons, struct, structType);
    this.buildSecondaryWeaponActionButton(buttons, struct, structType);
    this.buildStealthModeActionButton(buttons, struct, structType);
    this.buildMoveActionButton(buttons, struct, structType);
    this.buildDefendActionButton(buttons, struct, structType);
    this.buildConsumeAlphaActionButton(buttons, struct, structType);
    this.buildProductionActionButton(buttons, struct, structType);

    return buttons.join('');
  }

  /**
   * Attaches click handlers to struct action buttons.
   *
   * @param {Struct} struct
   * @param {StructType} structType
   */
  attachStructActionButtonHandlers(struct, structType) {
    this.attachPrimaryWeaponButtonHandler(struct, structType);
    this.attachSecondaryWeaponButtonHandler(struct, structType);
    this.attachStealthModeButtonHandler(struct, structType);
    this.attachMoveButtonHandler(struct, structType);
    this.attachDefendButtonHandler(struct, structType);
    this.attachConsumeAlphaButtonHandler(struct, structType);
  }

  renderHTML() {
    let actionChunkLeftHTML = '';
    let actionChunkRightHTML = `
      <div id="${this.connectorId}" class="sui-panel-connector hidden"></div>
      <div id="${this.actionChunkId}" class="sui-panel-chunk hidden"></div>
    `;

    if (this.align === 'right') {
      actionChunkLeftHTML = `
        <div id="${this.actionChunkId}" class="sui-panel-chunk hidden"></div>
        <div id="${this.connectorId}" class="sui-panel-connector hidden"></div>
      `;
      actionChunkRightHTML = '';
    }

    return `
      <div id="${this.id}" class="sui-panel-wrapper-fit-content action-bar-bottom-${this.align}">
        <div class="sui-panel ${this.themeClass}" data-sui-theme="${this.theme}">
          <div class="sui-panel-edge-left"></div>
          
            ${actionChunkLeftHTML}
          
            ${this.renderPortraitChunkHTML()}
            
            ${actionChunkRightHTML}
                      
          <div class="sui-panel-edge-right"></div>
        </div>
      </div>
    `;
  }
}
