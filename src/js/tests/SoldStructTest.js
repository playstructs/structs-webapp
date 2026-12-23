import {DTest, DTestSuite} from "../framework/DTestFramework";
import {GuildAPI} from "../api/GuildAPI";
import {StructManager} from "../managers/StructManager";
import {KeyPlayer} from "../models/KeyPlayer";
import {Struct} from "../models/Struct";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {EVENTS} from "../constants/Events";
import {MAP_TYPES} from "../constants/MapConstants";
import {STRUCT_STATUS_FLAGS} from "../constants/StructConstants";
import {HUDViewModel} from "../view_models/HUDViewModel";

/**
 * A ship sold to a Fleet Depot leaves the chain at once, so the next read of it
 * finds nothing.
 */
export class SoldStructTest extends DTestSuite {

  constructor() {
    super('SoldStructTest');
  }

  /**
   * @param {string} id
   * @param {number} status
   * @return {{gameState: object, structManager: StructManager, events: string[]}}
   */
  static givenAFleetStructTheChainNoLongerHas(id, status) {
    const keyPlayers = {};
    Object.values(PLAYER_TYPES).forEach(playerType => {
      keyPlayers[playerType] = new KeyPlayer(playerType, true, MAP_TYPES.ALPHA_BASE);
    });
    keyPlayers[PLAYER_TYPES.PLAYER].id = '1-1';
    keyPlayers[PLAYER_TYPES.PLAYER].player = {planet_id: '2-1'};
    const struct = Object.assign(new Struct(), {
      id, owner: '1-1', location_type: 'fleet', location_id: '9-1', operating_ambit: 'space', slot: 0, type: 2, status,
    });
    keyPlayers[PLAYER_TYPES.PLAYER].structs[struct.id] = struct;

    const gameState = {
      keyPlayers,
      previewDefenderStructs: {},
      previewAttackerStructs: {},
      [MAP_TYPES.ALPHA_BASE]: {mapId: 'alpha-base-map'},
      removeStruct: id => delete keyPlayers[PLAYER_TYPES.PLAYER].structs[id],
      removePendingBuild: () => {},
    };
    const guildAPI = Object.create(GuildAPI.prototype);
    guildAPI.apiUrl = '';
    guildAPI.ajax = {get: async () => ({})};
    guildAPI.guildAPIResponseFactory = {make: () => ({success: true, data: null, meta: {}})};
    guildAPI.structFactory = {make: () => { throw new Error('There is nothing to make a struct from'); }};
    const structManager = new StructManager(gameState, guildAPI, null);
    structManager.getTileTypeFromStruct = () => 'fleet';
    return {gameState, structManager};
  }

  soldShipLeavesItsTileTest = new DTest('soldShipLeavesItsTileTest', async function() {
    const {gameState, structManager} = SoldStructTest.givenAFleetStructTheChainNoLongerHas(
      '5-9',
      STRUCT_STATUS_FLAGS.BUILT | STRUCT_STATUS_FLAGS.ONLINE
    );
    const cleared = [];
    const onClear = event => {
      if (event.structId === '5-9') cleared.push([event.mapId, event.slot, event.playerId].join());
    };
    window.addEventListener(EVENTS.CLEAR_STRUCT_TILE, onClear);
    HUDViewModel.currentSelectedTile = {structId: '5-9'};

    const result = await structManager.refreshStruct('5-9', MAP_TYPES.ALPHA_BASE);

    window.removeEventListener(EVENTS.CLEAR_STRUCT_TILE, onClear);
    this.assertEquals(result, null);
    this.assertEquals(gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs['5-9'], undefined);
    this.assertEquals(cleared.join('|'), 'alpha-base-map,0,1-1');
    this.assertEquals(HUDViewModel.currentSelectedTile.structId, null);
    HUDViewModel.currentSelectedTile = null;

    // Asking again, or about one never seen, changes nothing.
    this.assertEquals(await structManager.refreshStruct('5-9', MAP_TYPES.ALPHA_BASE), null);
  });

  // Known to be destroyed, and no longer in its slot either.
  sweptStructLeavesTooTest = new DTest('sweptStructLeavesTooTest', async function() {
    const {gameState, structManager} = SoldStructTest.givenAFleetStructTheChainNoLongerHas(
      '5-19',
      STRUCT_STATUS_FLAGS.BUILT | STRUCT_STATUS_FLAGS.DESTROYED
    );
    this.assertEquals(await structManager.refreshStruct('5-19', MAP_TYPES.ALPHA_BASE), null);
    this.assertEquals(gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs['5-19'], undefined);
  });
}
