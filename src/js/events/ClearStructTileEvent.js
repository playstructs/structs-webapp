import {EVENTS} from "../constants/Events";

export class ClearStructTileEvent extends CustomEvent {
  /**
   * @param {string} mapId
   * @param {string} tileType
   * @param {string} ambit
   * @param {number} slot
   * @param {string} playerId
   * @param {string|null} structId when given, a tile that already shows another struct is left alone
   */
  constructor(mapId, tileType, ambit, slot, playerId, structId = null) {
    super(EVENTS.CLEAR_STRUCT_TILE);
    this.mapId = mapId;
    this.tileType = tileType;
    this.ambit = ambit;
    this.slot = slot;
    this.playerId = playerId;
    this.structId = structId;
  }
}

