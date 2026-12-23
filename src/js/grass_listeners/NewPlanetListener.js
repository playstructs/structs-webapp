import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {MenuPage} from "../framework/MenuPage";
import {PLANET_CARD_TYPES} from "../constants/PlanetCardTypes";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ClearTileSelectionEvent} from "../events/ClearTileSelectionEvent";
import {PlayerPlanetChangedEvent} from "../events/PlayerPlanetChangedEvent";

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

      Promise.all([
        this.guildAPI.getPlanet(messageData.planet_id),
        this.guildAPI.getFleetByPlayerId(playerId),
        this.structManager.readStructs(playerId)
      ]).then(([planet, fleet, structs]) => {

        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setPlanet(planet);
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setPlanetShieldHealth(this.gameState.currentBlockHeight);
        this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setFleet(fleet);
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