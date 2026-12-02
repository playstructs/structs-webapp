import {EVENTS} from "../constants/Events";

/**
 * The player arrived on a planet (signup or departure) and its planet, fleet
 * and structs have been loaded.
 */
export class PlayerPlanetChangedEvent extends CustomEvent {

  /**
   * @param {string} planetId
   */
  constructor(planetId) {
    super(EVENTS.PLAYER_PLANET_CHANGED);
    this.planetId = planetId;
  }
}
