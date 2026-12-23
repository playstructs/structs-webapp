import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {MenuPage} from "../framework/MenuPage";
import {PLANET_CARD_TYPES} from "../constants/PlanetCardTypes";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ClearTileSelectionEvent} from "../events/ClearTileSelectionEvent";
import {PlayerPlanetChangedEvent} from "../events/PlayerPlanetChangedEvent";

/** Wait before asking again, while the fleet is still on its way into the API's answers. */
const RETRY_MS = 1000;
/** Longest wait between reads that keep failing. */
const MAX_RETRY_MS = 15000;
/** Complete answers to ask for before going on with what there is. */
const MAX_READS = 15;

export class NewPlanetListener extends AbstractGrassListener {

  static NAME = 'NEW_PLANET';

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {MapManager} mapManager
   * @param {StructManager} structManager
   */
  constructor(
    gameState,
    guildAPI,
    mapManager,
    structManager
  ) {
    super(NewPlanetListener.NAME);
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.mapManager = mapManager;
    this.structManager = structManager;
    this.redirectControllerName = 'Fleet';
    this.redirectPageName = 'index';
    this.redirectOptions = {planetCardType: PLANET_CARD_TYPES.ALPHA_BASE_ARRIVED};
    this.redirectCallback = () => {};
    this.wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Whether the answers show the fleet at the planet with its Command Ship. The
   * chain moves the fleet there in the block that creates the planet, and a new
   * player's fleet and Command Ship are created in that block too. An answer can
   * still be older than that: signup asked for the same fleet and structs
   * moments earlier, and a proxy in front of the API may repeat what it said.
   *
   * @param {string} planetId
   * @param {Planet} planet
   * @param {Fleet} fleet
   * @param {Struct[]} structs
   * @return {boolean}
   */
  hasArrived(planetId, planet, fleet, structs) {
    return planet.id === planetId
      && fleet.location_id === planetId
      && (!fleet.command_struct || structs.some(struct => struct.id === fleet.command_struct));
  }

  /**
   * Reads the planet, fleet and structs until they show the fleet's arrival.
   *
   * @param {string} planetId
   * @param {string} playerId
   * @return {Promise<{planet: Planet, fleet: Fleet, structs: object}|null>} null
   * once the player has signed out
   */
  async readArrival(planetId, playerId) {
    let reads = 0;
    let retryMs = RETRY_MS;

    while (
      this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id === playerId
      && this.gameState.isSessionCurrent?.() !== false
    ) {
      try {
        const [planet, fleet, structs] = await Promise.all([
          this.guildAPI.getPlanet(planetId),
          this.guildAPI.getFleetByPlayerId(playerId),
          this.structManager.readStructs(playerId)
        ]);
        reads++;
        retryMs = RETRY_MS;
        if (this.hasArrived(planetId, planet, fleet, structs.structs) || reads >= MAX_READS) {
          return {planet, fleet, structs};
        }
      } catch (error) {
        console.debug('[NewPlanet] the arrival could not be read:', error);
        retryMs = Math.min(MAX_RETRY_MS, retryMs * 2);
      }
      await this.wait(retryMs);
    }

    return null;
  }

  handler(messageData) {
    if (
      this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player
      && messageData.category === 'player_consensus'
      // Not matched on the subject, which names the guild the player is in now.
      && messageData.id === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id
      && messageData.planet_id
    ) {
      this.shouldUnregister = () => true;
      const playerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;

      this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.planet_id = messageData.planet_id;

      this.readArrival(messageData.planet_id, playerId).then(arrival => {
        if (!arrival) {
          return;
        }
        const {planet, fleet, structs} = arrival;

        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setPlanet(planet);
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setPlanetShieldHealth(this.gameState.currentBlockHeight);
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setFleet(fleet);
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.planet_id = messageData.planet_id;
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player.fleet_id = fleet.id;
        // Leave out abandoned planetary structs, which would otherwise render as
        // destroyed on the new planet.
        this.structManager.setStructs(PLAYER_TYPES.PLAYER, structs, struct =>
          struct.location_type === 'fleet' || struct.location_id === messageData.planet_id
        );

        this.mapManager.configureAlphaBaseMap();
        this.gameState.alphaBaseMap.render();

        // Any tile selected on the previous planet is no longer valid so clear it
        window.dispatchEvent(new ClearTileSelectionEvent());

        // Also the signal that a brand-new player has a planet: signup never
        // dispatches LoginCompleteEvent.
        window.dispatchEvent(new PlayerPlanetChangedEvent(messageData.planet_id));

        MenuPage.router.goto(this.redirectControllerName, this.redirectPageName, this.redirectOptions);

        this.redirectCallback();
      });
    }
  }
}