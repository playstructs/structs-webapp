import {Struct} from "../models/Struct";
import {RefreshActionBarEvent} from "../events/RefreshActionBarEvent";
import {HUDViewModel} from "../view_models/HUDViewModel";
import {EVENTS} from "../constants/Events";

export class DestroyedStructManager {

  /**
   * @param {GameState} gameState
   * @param {StructManager} structManager
   */
  constructor(gameState, structManager) {
    this.gameState = gameState;
    this.structManager = structManager;
    this.destroyedStructs = {};
  }

  /**
   * @param {string} playerType
   * @param {Struct} struct
   */
  track(playerType, struct) {
    if (struct.isDestroyed()) {
      this.destroyedStructs[struct.id] = {
        playerType: playerType,
        struct: struct
      };
    }
  }

  /**
   * @param {string} playerType
   */
  trackAll(playerType) {
    Object.keys(this.gameState.keyPlayers[playerType].structs).forEach((structId) => {
      this.track(playerType, this.gameState.keyPlayers[playerType].structs[structId]);
    });
  }

  sweep() {
    const keys = Object.keys(this.destroyedStructs);

    for (let i = 0; i < keys.length; i++) {

      const item = this.destroyedStructs[keys[i]];

      if (this.structManager.isSwept(item.struct)) {

        delete(this.destroyedStructs[keys[i]]);
        delete this.gameState.keyPlayers[item.playerType].structs[item.struct.id];

        const mapId = this.structManager.getMapIdByPlayerTypeAndStruct(item.struct, item.playerType);
        const tileType = this.structManager.getTileTypeFromStruct(item.struct);

        // An abandoned struct's old position belongs to whatever is on the new planet now.
        if (mapId && tileType && !this.structManager.isAbandonedPlanetaryStruct(item.struct)) {

          const wasSelected = HUDViewModel.currentSelectedTile?.structId === item.struct.id;

          this.structManager.clearStructTile(item.struct, mapId);

          // The slot is free again, so offer what an empty tile does.
          if (wasSelected) {
            window.dispatchEvent(new RefreshActionBarEvent());
          }

        }

      }
    }
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;
    window.addEventListener(EVENTS.BLOCK_HEIGHT_CHANGED, () => {
      this.sweep();
    });

    window.addEventListener(EVENTS.TRACK_DESTROYED_STRUCTS, (event) => {
      this.trackAll(event.playerType);
    });

    window.addEventListener(EVENTS.TRACK_DESTROYED_STRUCT, (event) => {
      const struct = this.structManager.getStructById(event.structId);
      if (struct) {
        this.track(event.playerType, struct);
      }
    });
  }

}
