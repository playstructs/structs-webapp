import {PLANET_CARD_TYPES} from "../constants/PlanetCardTypes";
import {PlanetCardComponent} from "../view_models/components/PlanetCardComponent";
import {MenuPage} from "../framework/MenuPage";
import {RAID_STATUS} from "../constants/RaidStatus";
import {NewPlanetListener} from "../grass_listeners/NewPlanetListener";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ClearTileSelectionEvent} from "../events/ClearTileSelectionEvent";
import {TX_STATUS} from "../models/SigningTransaction";
import {NumberFormatter} from "../util/NumberFormatter";

export class PlanetCardBuilder {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {GrassManager} grassManager
   * @param {FleetManager} fleetManager
   * @param {PlanetManager} planetManager
   * @param {MapManager} mapManager
   * @param {RaidManager} raidManager
   * @param {StructManager} structManager
   * @param {SectorBlitzManager|null} sectorBlitzManager
   */
  constructor(
    gameState,
    guildAPI,
    grassManager,
    fleetManager,
    planetManager,
    mapManager,
    raidManager,
    structManager,
    sectorBlitzManager = null
  ) {
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.grassManager = grassManager;
    this.fleetManager = fleetManager;
    this.planetManager = planetManager;
    this.mapManager = mapManager;
    this.raidManager = raidManager;
    this.structManager = structManager;
    this.numberFormatter = new NumberFormatter();
    this.sectorBlitzManager = sectorBlitzManager;
    this.alphaBaseLoadingId = 'alpha-base-planet-card-loading';
    this.insufficientEnergyTooltip = 'Insufficient Energy. Deactivate Structs to reduce Energy draw.';
  }

  /**
   * @return {PlanetCardComponent}
   */
  createAlphaBasePlanetCard() {
    return new PlanetCardComponent(
      this.gameState,
      'alpha-base',
      false
    );
  }

  /**
   * @return {PlanetCardComponent}
   */
  createRaidPlanetCard() {
    return new PlanetCardComponent(
      this.gameState,
      'raid',
      true
    )
  }

  showAlphaBaseMap() {
    this.gameState.setActiveMapContainerId(MAP_CONTAINER_IDS.ALPHA_BASE);
    this.mapManager.showMap(MAP_CONTAINER_IDS.ALPHA_BASE);
    window.dispatchEvent(new ClearTileSelectionEvent());
    MenuPage.close();
  }

  showRaidMap() {
    this.gameState.setActiveMapContainerId(MAP_CONTAINER_IDS.RAID);
    this.mapManager.showMap(MAP_CONTAINER_IDS.RAID);
    window.dispatchEvent(new ClearTileSelectionEvent());
    MenuPage.close();
  }

  buildAlphaBaseLoading(alphaBaseCard, type) {
    if (type !== PLANET_CARD_TYPES.ALPHA_BASE_LOADING) {
      return;
    }

    alphaBaseCard.hasGeneralMessage = true;
    alphaBaseCard.generalMessageIconClass = 'hidden';
    alphaBaseCard.generalMessage = `<img id="${this.alphaBaseLoadingId}" src="/img/loading-3-dots.gif" class="loading-3-dots" alt="3 dots loading animation">`;
  }

  /**
   * @param {PlanetCardComponent} alphaBaseCard
   */
  configureAlphaBaseCardCounterUpdateHandlers(alphaBaseCard) {
    alphaBaseCard.undiscoveredOreUpdateHandler = (event) => {
      if (event.playerType !== PLAYER_TYPES.PLAYER) {
        return;
      }
      const display = document.getElementById(`${alphaBaseCard.undiscoveredOreId}-value`);
      if (display) {
        display.innerHTML = this.numberFormatter.formatGramsHTML(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.undiscovered_ore);
      }
    };
    alphaBaseCard.alphaOreUpdateHandler = (event) => {
      if (event.playerType !== PLAYER_TYPES.PLAYER) {
        return;
      }
      const display = document.getElementById(`${alphaBaseCard.alphaOreId}-value`);
      if (display) {
        display.innerHTML = this.numberFormatter.formatGramsHTML(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.ore);
      }
    };
    alphaBaseCard.deployedStructsUpdateHandler = (event) => {
      if (event.playerType !== PLAYER_TYPES.PLAYER) {
        return;
      }
      const display = document.getElementById(`${alphaBaseCard.deployedStructsId}-value`);
      if (display) {
        display.innerHTML = this.structManager.getStructCountByPlayerType(PLAYER_TYPES.PLAYER);
      }
    };
  }

  /**
   * @param {PlanetCardComponent} alphaBaseCard
   * @param {string} type
   */
  buildAlphaBaseActive(alphaBaseCard, type) {
    if (type !== PLANET_CARD_TYPES.ALPHA_BASE_ACTIVE) {
      return;
    }

    alphaBaseCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.name;

    alphaBaseCard.hasStatusGroup = true;
    alphaBaseCard.undiscoveredOre = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.undiscovered_ore;
    alphaBaseCard.alphaOre = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.ore;
    alphaBaseCard.deployedStructs = this.structManager.getStructCountByPlayerType(PLAYER_TYPES.PLAYER);

    this.configureAlphaBaseCardCounterUpdateHandlers(alphaBaseCard);

    alphaBaseCard.hasPrimaryBtn = true;
    alphaBaseCard.primaryBtnLabel = 'Command';
    alphaBaseCard.primaryBtnHandler = () => {
      this.showAlphaBaseMap();
    }
  }

  buildAlphaBaseCompleted(alphaBaseCard, type) {
    if (
      type !== PLANET_CARD_TYPES.ALPHA_BASE_COMPLETED
      && type !== PLANET_CARD_TYPES.ALPHA_BASE_DEPART_FAILED
    ) {
      return;
    }

    alphaBaseCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.name;

    alphaBaseCard.hasStatusGroup = true;
    alphaBaseCard.undiscoveredOre = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.undiscovered_ore;
    alphaBaseCard.alphaOre = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.ore;
    alphaBaseCard.deployedStructs = this.structManager.getStructCountByPlayerType(PLAYER_TYPES.PLAYER);

    this.configureAlphaBaseCardCounterUpdateHandlers(alphaBaseCard);

    alphaBaseCard.hasAlert = true;
    if (type === PLANET_CARD_TYPES.ALPHA_BASE_DEPART_FAILED) {
      alphaBaseCard.alertMessage = 'Failed to depart.';
    } else {
      alphaBaseCard.alertIconColorClass = 'sui-text-primary';
      alphaBaseCard.alertMessage = 'All Alpha extracted.';
    }

    alphaBaseCard.hasPrimaryBtn = true;
    alphaBaseCard.primaryBtnLabel = 'Command';
    alphaBaseCard.primaryBtnHandler = () => {
      this.showAlphaBaseMap();
    }

    if (this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].isCommandStructOnPlanet()) {
      alphaBaseCard.hasSecondaryBtn = true;
      alphaBaseCard.secondaryBtnLabel = 'Depart';
      alphaBaseCard.secondaryBtnRequiresEnergy = true;
      alphaBaseCard.insufficientEnergyTooltip = this.insufficientEnergyTooltip;
      alphaBaseCard.secondaryBtnHandler = () => {
        MenuPage.router.goto('Fleet', 'index', {
          planetCardType: PLANET_CARD_TYPES.ALPHA_BASE_DEPART
        });
      }
    }
  }

  /**
   * Settled without a new planet: stop waiting for one and hand the card back.
   *
   * @param {NewPlanetListener} newPlanetListener
   * @param {*} error
   */
  departFailed(newPlanetListener, error) {
    console.warn('[PlanetCardBuilder] explore was not completed:', error);

    if (this.grassManager.getListener(newPlanetListener.name) === newPlanetListener) {
      this.grassManager.unregisterListener(newPlanetListener.name);
    }

    // Only take the player back if they are still waiting on this page.
    if (document.getElementById(this.alphaBaseLoadingId)) {
      MenuPage.router.goto(
        'Fleet',
        'index',
        {planetCardType: PLANET_CARD_TYPES.ALPHA_BASE_DEPART_FAILED},
        {replace: true}
      );
    }
  }

  /**
   * @param {NewPlanetListener} newPlanetListener
   * @return {Promise<void>}
   */
  async depart(newPlanetListener) {
    try {
      const transaction = await this.planetManager.findNewPlanet();
      if (transaction?.status !== TX_STATUS.SUCCEEDED) {
        this.departFailed(newPlanetListener, transaction?.error);
      }
    } catch (error) {
      this.departFailed(newPlanetListener, error);
    }
  }

  /**
   * @param {PlanetCardComponent} alphaBaseCard
   * @param {string} type
   */
  buildAlphaBaseDepart(alphaBaseCard, type) {
    if (type !== PLANET_CARD_TYPES.ALPHA_BASE_DEPART) {
      return;
    }

    alphaBaseCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.name;

    alphaBaseCard.hasAlert = true;
    alphaBaseCard.alertMessage = 'Depart planet?';

    alphaBaseCard.hasGeneralMessage = true;
    alphaBaseCard.generalMessageIconClass = 'hidden';
    alphaBaseCard.generalMessage = `Fleet will travel to an undiscovered world.`;

    alphaBaseCard.hasPrimaryBtn = true;
    alphaBaseCard.primaryBtnLabel = 'Confirm';
    alphaBaseCard.primaryBtnRequiresEnergy = true;
    alphaBaseCard.insufficientEnergyTooltip = this.insufficientEnergyTooltip;
    alphaBaseCard.primaryBtnHandler = () => {
      const newPlanetListener = new NewPlanetListener(
        this.gameState,
        this.guildAPI,
        this.mapManager,
        this.structManager
      );

      this.grassManager.registerListener(newPlanetListener);

      MenuPage.router.goto('Fleet', 'index', {planetCardType: PLANET_CARD_TYPES.ALPHA_BASE_LOADING});

      this.depart(newPlanetListener).then();
    }

    alphaBaseCard.hasSecondaryBtn = true;
    alphaBaseCard.secondaryBtnLabel = 'Cancel';
    alphaBaseCard.secondaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index');
    }
  }

  buildAlphaBaseArrived(alphaBaseCard, type) {
    if (type !== PLANET_CARD_TYPES.ALPHA_BASE_ARRIVED) {
      return;
    }

    alphaBaseCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.name;

    alphaBaseCard.hasGeneralMessage = true;
    alphaBaseCard.generalMessageIconClass = 'icon-planet';
    alphaBaseCard.generalMessage = `Fleet has arrived at ${this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.name}.`;

    alphaBaseCard.hasPrimaryBtn = true;
    alphaBaseCard.primaryBtnLabel = 'View';
    alphaBaseCard.primaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index');
      this.showAlphaBaseMap();
    }

    alphaBaseCard.hasSecondaryBtn = true;
    alphaBaseCard.secondaryBtnLabel = 'Dismiss';
    alphaBaseCard.secondaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index');
    }
  }

  /**
   * @param {string} type
   * @param {PlanetCardComponent} raidCard
   */
  buildRaidLoading(raidCard, type) {
    if (type !== PLANET_CARD_TYPES.RAID_LOADING) {
      return;
    }

    raidCard.hasGeneralMessage = true;
    raidCard.generalMessageIconClass = 'hidden';
    raidCard.generalMessage = `<img src="/img/loading-3-dots.gif" class="loading-3-dots" alt="3 dots loading animation">`;
  }

  /**
   * @param {string} type
   * @param {PlanetCardComponent} raidCard
   */
  buildRaidNone(raidCard, type) {
    if (type !== PLANET_CARD_TYPES.RAID_NONE) {
      return;
    }

    raidCard.hasGeneralMessage = true;
    raidCard.generalMessageIconClass = 'hidden';
    raidCard.generalMessage = 'No Raid active.';

    raidCard.hasSecondaryBtn = true;
    raidCard.secondaryBtnLabel = 'Scan';
    raidCard.secondaryBtnHandler = () => {
      // During Sector Blitz, Scan starts from the Sector Map, which acts as a sector filter.
      MenuPage.router.goto('Fleet', this.sectorBlitzManager?.isActive() ? 'sectorMap' : 'scan');
    }
  }

  /**
   * @param {string} type
   * @param {PlanetCardComponent} raidCard
   */
  buildRaidNoCommandStruct(raidCard, type) {
    if (type !== PLANET_CARD_TYPES.RAID_NO_COMMAND_STRUCT) {
      return;
    }

    raidCard.hasAlert = true;
    raidCard.alertMessage = 'No CMD Ship.';
  }

  /**
   * @param {string} type
   * @param {PlanetCardComponent} raidCard
   */
  buildRaidStarted(raidCard, type) {
    if (type !== PLANET_CARD_TYPES.RAID_STARTED) {
      return;
    }

    raidCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].getUsername();

    raidCard.hasGeneralMessage = true;
    raidCard.generalMessageIconClass = 'icon-raid';
    raidCard.generalMessage = `Fleet has begun raid on ${this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].getUsername()}.`;

    raidCard.hasPrimaryBtn = true;
    raidCard.primaryBtnLabel = 'View';
    raidCard.primaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index');
      this.showRaidMap();
    }

    raidCard.hasSecondaryBtn = true;
    raidCard.secondaryBtnLabel = 'Dismiss';
    raidCard.secondaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index');
    }
  }

  /**
   * @param {string} type
   * @param {PlanetCardComponent} raidCard
   */
  buildRaidActive(raidCard, type) {
    if (type !== PLANET_CARD_TYPES.RAID_ACTIVE) {
      return;
    }

    raidCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].getUsername();

    raidCard.hasStatusGroup = true;
    raidCard.undiscoveredOre = this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planet.undiscovered_ore;
    raidCard.alphaOre = this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].player.ore;
    raidCard.deployedStructs = this.structManager.getStructCountByPlayerType(PLAYER_TYPES.RAID_ENEMY);

    raidCard.undiscoveredOreUpdateHandler = (event) => {
      if (event.playerType !== PLAYER_TYPES.RAID_ENEMY) {
        return;
      }
      const display = document.getElementById(`${raidCard.undiscoveredOreId}-value`);
      if (display) {
        display.innerHTML = this.numberFormatter.formatGramsHTML(this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planet.undiscovered_ore);
      }
    };
    raidCard.alphaOreUpdateHandler = (event) => {
      if (event.playerType !== PLAYER_TYPES.RAID_ENEMY) {
        return;
      }
      const display = document.getElementById(`${raidCard.alphaOreId}-value`);
      if (display) {
        display.innerHTML = this.numberFormatter.formatGramsHTML(this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].player.ore);
      }
    };
    raidCard.deployedStructsUpdateHandler = (event) => {
      if (event.playerType !== PLAYER_TYPES.RAID_ENEMY) {
        return;
      }
      const display = document.getElementById(`${raidCard.deployedStructsId}-value`);
      if (display) {
        display.innerHTML = this.structManager.getStructCountByPlayerType(PLAYER_TYPES.RAID_ENEMY);
      }
    };

    raidCard.hasPrimaryBtn = true;
    raidCard.primaryBtnLabel = 'Command';
    raidCard.primaryBtnHandler = () => {
      this.showRaidMap();
    }

    raidCard.hasSecondaryBtn = true;
    raidCard.secondaryBtnLabel = 'Retreat';
    raidCard.secondaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index', {raidCardType: PLANET_CARD_TYPES.RAID_RETREAT})
    }
  }

  /**
   * @param {string} type
   * @param {PlanetCardComponent} raidCard
   */
  buildRaidRetreat(raidCard, type) {
    if (type !== PLANET_CARD_TYPES.RAID_RETREAT) {
      return;
    }

    raidCard.planetName = this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].getUsername();

    raidCard.hasAlert = true;
    raidCard.alertMessage = 'Abandon raid?';

    raidCard.hasGeneralMessage = true;
    raidCard.generalMessageIconClass = 'hidden';
    raidCard.generalMessage = `Fleet will return to Alpha Base.`;

    raidCard.hasPrimaryBtn = true;
    raidCard.primaryBtnLabel = 'Confirm';
    raidCard.primaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index', {raidCardType: PLANET_CARD_TYPES.RAID_LOADING})
      this.fleetManager.moveFleet(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.id).then();
    }

    raidCard.hasSecondaryBtn = true;
    raidCard.secondaryBtnLabel = 'Cancel';
    raidCard.secondaryBtnHandler = () => {
      MenuPage.router.goto('Fleet', 'index');
    }
  }

  /**
   * The menu page is restored after a reload with the card it last showed, but
   * nothing is left waiting for the new planet by then.
   *
   * @param {string} type
   * @return {boolean}
   */
  isAlphaBaseCardTypeStale(type) {
    if (type === PLANET_CARD_TYPES.ALPHA_BASE_LOADING) {
      return !this.grassManager.getListener(NewPlanetListener.NAME);
    }

    return type === PLANET_CARD_TYPES.ALPHA_BASE_DEPART_FAILED
      && this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.undiscovered_ore !== 0;
  }

  /**
   * @param {string|null} selectedType
   */
  determineAlphaBaseCardType(selectedType = null) {

    const selectAlphaBaseTypes = [
      PLANET_CARD_TYPES.ALPHA_BASE_LOADING,
      PLANET_CARD_TYPES.ALPHA_BASE_ACTIVE,
      PLANET_CARD_TYPES.ALPHA_BASE_COMPLETED,
      PLANET_CARD_TYPES.ALPHA_BASE_DEPART,
      PLANET_CARD_TYPES.ALPHA_BASE_DEPART_FAILED,
      PLANET_CARD_TYPES.ALPHA_BASE_ARRIVED
    ];

    let type = PLANET_CARD_TYPES.ALPHA_BASE_ACTIVE;

    if (selectAlphaBaseTypes.includes(selectedType) && !this.isAlphaBaseCardTypeStale(selectedType)) {

      type = selectedType;

    } else if (this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet.undiscovered_ore === 0) {

      type = PLANET_CARD_TYPES.ALPHA_BASE_COMPLETED;

    }

    return type;
  }

  /**
   * @param {string|null} selectedType
   * @return {string}
   */
  determineRaidCardType(selectedType = null) {
    const selectRaidTypes = [
      PLANET_CARD_TYPES.RAID_LOADING,
      PLANET_CARD_TYPES.RAID_NO_COMMAND_STRUCT,
      PLANET_CARD_TYPES.RAID_NONE,
      PLANET_CARD_TYPES.RAID_ACTIVE,
      PLANET_CARD_TYPES.RAID_RETREAT
    ];

    let type = PLANET_CARD_TYPES.RAID_NONE;

    if (selectRaidTypes.includes(selectedType)) {

      type = selectedType;

    } else if (this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.status === RAID_STATUS.REQUESTED) {

      type = PLANET_CARD_TYPES.RAID_LOADING;

    } else if (
      selectedType === PLANET_CARD_TYPES.RAID_STARTED
      && this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.status === RAID_STATUS.INITIATED
    ) {

      type = PLANET_CARD_TYPES.RAID_STARTED;

    } else if (
      this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.status === RAID_STATUS.INITIATED
      || this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.status === RAID_STATUS.ONGOING
      || this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planetRaidInfo.status === RAID_STATUS.SHIELDS_VULNERABLE
    ) {

      type = PLANET_CARD_TYPES.RAID_ACTIVE;

    } else if (!this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].isCommandStructAlive()) {

      // Last, so that a raid already under way is still shown: the branches
      // above have ruled one out by the time a missing command ship matters.
      type = PLANET_CARD_TYPES.RAID_NO_COMMAND_STRUCT;

    }

    // The raid status can be known before the enemy's planet and player finish
    // loading (e.g. a GRASS message re-renders the fleet index mid-login).
    if (
      type === PLANET_CARD_TYPES.RAID_ACTIVE
      && (
        !this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].planet
        || !this.gameState.keyPlayers[PLAYER_TYPES.RAID_ENEMY].player
      )
    ) {
      type = PLANET_CARD_TYPES.RAID_LOADING;
    }

    return type;
  }

  /**
   * @param {string|null} selectedType
   * @return {PlanetCardComponent}
   */
  buildAlphaBaseCard(selectedType = null) {
    let planetCard = this.createAlphaBasePlanetCard();

    const type = this.determineAlphaBaseCardType(selectedType);
    console.log(type);

    this.buildAlphaBaseLoading(planetCard, type);
    this.buildAlphaBaseActive(planetCard, type);
    this.buildAlphaBaseCompleted(planetCard, type);
    this.buildAlphaBaseDepart(planetCard, type);
    this.buildAlphaBaseArrived(planetCard, type);

    return planetCard;
  }

  /**
   * @param {string|null} selectedType
   * @return {PlanetCardComponent}
   */
  buildRaidCard(selectedType = null) {
    let planetCard = this.createRaidPlanetCard();

    const type = this.determineRaidCardType(selectedType);

    this.buildRaidLoading(planetCard, type);
    this.buildRaidNone(planetCard, type);
    this.buildRaidNoCommandStruct(planetCard, type);
    this.buildRaidStarted(planetCard, type);
    this.buildRaidActive(planetCard, type);
    this.buildRaidRetreat(planetCard, type);

    return planetCard;
  }

  /**
   * @param {boolean} isRaidCard
   * @param {string|null} selectedType
   * @return {PlanetCardComponent}
   */
  build(isRaidCard = false, selectedType = null) {
    return isRaidCard
      ? this.buildRaidCard(selectedType)
      : this.buildAlphaBaseCard(selectedType);
  }
}