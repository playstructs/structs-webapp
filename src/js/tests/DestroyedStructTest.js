import {DTest, DTestSuite} from "../framework/DTestFramework";
import {StructListener} from "../grass_listeners/StructListener";
import {DestroyedStructManager} from "../managers/DestroyedStructManager";
import {StructManager} from "../managers/StructManager";
import {KeyPlayer} from "../models/KeyPlayer";
import {Struct} from "../models/Struct";
import {AttackTargetUtil} from "../util/AttackTargetUtil";
import {ActionBarComponent} from "../view_models/components/hud/ActionBarComponent";
import {MapStructHUDLayerComponent} from "../view_models/components/map/MapStructHUDLayerComponent";
import {MapStructLayerComponent} from "../view_models/components/map/MapStructLayerComponent";
import {MapTileSelectionComponent} from "../view_models/components/map/MapTileSelectionComponent";
import {EVENTS} from "../constants/Events";
import {MAP_COL_DIVIDER, MAP_TYPES} from "../constants/MapConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {STRUCT_STATUS_FLAGS} from "../constants/StructConstants";

const DESTROYED_AT = 4796001;
const WRECK = STRUCT_STATUS_FLAGS.MATERIALIZED | STRUCT_STATUS_FLAGS.BUILT | STRUCT_STATUS_FLAGS.DESTROYED;
const ONLINE = STRUCT_STATUS_FLAGS.MATERIALIZED | STRUCT_STATUS_FLAGS.BUILT | STRUCT_STATUS_FLAGS.ONLINE;

/**
 * A destroyed struct stays on the map as a wreck, keeping its built flag, until
 * the chain frees its slot at the start of the fifth block after. A replacement
 * can take the slot in that same block.
 */
export class DestroyedStructTest extends DTestSuite {

  constructor() {
    super('DestroyedStructTest');
  }

  /**
   * @param {string} id
   * @param {number} status
   * @param {object} fields
   * @return {Struct}
   */
  static makeStruct(id, status, fields = {}) {
    return Object.assign(new Struct(), {
      id, status, owner: '1-1', location_type: 'fleet', location_id: '9-1', operating_ambit: 'space', slot: 0, type: 2,
      destroyed_block: (status & STRUCT_STATUS_FLAGS.DESTROYED) ? DESTROYED_AT : null, ...fields
    });
  }

  /**
   * @param {Struct[]} structs
   * @param {number} currentBlockHeight
   * @return {{gameState: object, structManager: StructManager}}
   */
  static givenStructs(structs, currentBlockHeight) {
    const keyPlayers = {};
    Object.values(PLAYER_TYPES).forEach(playerType => {
      keyPlayers[playerType] = new KeyPlayer(playerType, true, MAP_TYPES.ALPHA_BASE);
    });
    keyPlayers[PLAYER_TYPES.PLAYER].id = '1-1';
    keyPlayers[PLAYER_TYPES.PLAYER].player = {planet_id: '2-1'};
    structs.forEach(struct => keyPlayers[PLAYER_TYPES.PLAYER].structs[struct.id] = struct);
    const animations = [];
    const gameState = {
      keyPlayers,
      currentBlockHeight,
      settings: {get: () => 5},
      previewDefenderStructs: {},
      previewAttackerStructs: {},
      [MAP_TYPES.ALPHA_BASE]: {mapId: 'wreck-test-map'},
      structTypes: {getStructTypeById: () => ({is_command: false, type: 'Stealth Bomber'})},
      actionBarLock: {isLocked: () => false},
      animations,
      animationEventQueue: {isPlaying: false, enqueue: event => animations.push(event), isStructAnimating: () => false},
      removeStruct: id => delete keyPlayers[PLAYER_TYPES.PLAYER].structs[id],
      setStruct: struct => keyPlayers[PLAYER_TYPES.PLAYER].structs[struct.id] = struct,
      getActiveMapId: () => 'wreck-test-map',
    };
    const structManager = new StructManager(gameState, null, null);
    structManager.isCommandStruct = () => false;
    structManager.getMapIdByPlayerTypeAndStruct = () => 'wreck-test-map';
    return {gameState, structManager};
  }

  /**
   * Runs fn on a window of its own, with the map's three layers listening on it
   * and each showing one tile in the wreck's slot.
   *
   * @param {{gameState: object, structManager: StructManager}} world
   * @param {string} shownStructId what every layer's tile holds
   * @param {function(object[], object[]): void} fn given the tiles and the layers
   */
  static withMapLayers({gameState, structManager}, shownStructId, fn) {
    const sharedWindow = global.window;
    const sharedDocument = global.document;
    const tiles = [0, 1, 2].map(() => {
      const attributes = {'data-struct-id': shownStructId};
      return {
        innerHTML: 'ship',
        getAttribute: name => attributes[name],
        setAttribute: (name, value) => attributes[name] = value,
      };
    });
    const names = ['struct-layer', 'hud-layer', 'selection-layer'];
    const handlers = [];

    global.window = {
      addEventListener: (type, handler) => handlers.push([type, handler]),
      removeEventListener: () => {},
      dispatchEvent: event => handlers.filter(([type]) => type === event.type).forEach(([, handler]) => handler(event)),
    };
    global.document = {
      getElementById: id => ({querySelector: () => tiles[names.indexOf(id)], querySelectorAll: () => []}),
    };
    try {
      const place = [[MAP_COL_DIVIDER], {id: '2-1'}, null, null, null, null];
      const layers = [
        new MapStructLayerComponent(gameState, structManager, ...place, names[0], 'wreck-test-map'),
        new MapStructHUDLayerComponent(gameState, structManager, null, ...place, names[1], 'wreck-test-map'),
        new MapTileSelectionComponent(gameState, null, structManager, ...place, names[2], 'wreck-test-map'),
      ];
      layers.forEach(layer => layer.initPageCode());
      fn(tiles, layers);
    } finally {
      global.window = sharedWindow;
      global.document = sharedDocument;
    }
  }

  // Destroyed at 4,796,001, the slot is free from 4,796,006.
  wreckIsSweptWhenTheChainFreesItsSlotTest = new DTest('wreckIsSweptWhenTheChainFreesItsSlotTest', function() {
    const wreck = DestroyedStructTest.makeStruct('5-90', WRECK);
    const world = DestroyedStructTest.givenStructs([wreck], DESTROYED_AT + 4);
    const structs = world.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs;
    const manager = new DestroyedStructManager(world.gameState, world.structManager);
    manager.track(PLAYER_TYPES.PLAYER, wreck);

    DestroyedStructTest.withMapLayers(world, '5-90', (tiles, layers) => {
      layers[1].deferredHudRenders.set('5-90', wreck);

      manager.sweep();
      this.assertEquals(structs['5-90'], wreck);
      this.assertEquals(tiles.map(tile => tile.getAttribute('data-struct-id')).join(), '5-90,5-90,5-90');

      world.gameState.currentBlockHeight = DESTROYED_AT + 5;
      manager.sweep();
      this.assertEquals(structs['5-90'], undefined);
      this.assertEquals(tiles.map(tile => tile.getAttribute('data-struct-id')).join(), ',,');
      this.assertEquals(tiles[0].innerHTML + tiles[1].innerHTML, '');
      // Held back for the animations, this would have drawn the wreck again.
      this.assertEquals(layers[1].deferredHudRenders.size, 0);
    });
  });

  // The replacement can be on the map before the block's own event arrives.
  sweepLeavesTheReplacementOnItsTileTest = new DTest('sweepLeavesTheReplacementOnItsTileTest', function() {
    const wreck = DestroyedStructTest.makeStruct('5-90', WRECK);
    const replacement = DestroyedStructTest.makeStruct('5-100', ONLINE);
    const world = DestroyedStructTest.givenStructs([wreck, replacement], DESTROYED_AT + 6);
    const manager = new DestroyedStructManager(world.gameState, world.structManager);
    manager.track(PLAYER_TYPES.PLAYER, wreck);

    DestroyedStructTest.withMapLayers(world, '5-100', tiles => {
      manager.sweep();
      this.assertEquals(tiles.map(tile => tile.getAttribute('data-struct-id')).join(), '5-100,5-100,5-100');
      this.assertEquals(tiles[0].innerHTML, 'ship');
    });
    this.assertEquals(Object.keys(world.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs).join(), '5-100');
  });

  replacementIsFoundAheadOfTheWreckTest = new DTest('replacementIsFoundAheadOfTheWreckTest', function() {
    const wreck = DestroyedStructTest.makeStruct('5-90', WRECK, {location_type: 'planet', location_id: '2-1'});
    const replacement = DestroyedStructTest.makeStruct('5-100', ONLINE, {location_type: 'planet', location_id: '2-1'});
    const find = structs => DestroyedStructTest.givenStructs(structs, DESTROYED_AT + 5).structManager
      .getStructIdByPositionAndPlayerId('1-1', 'planet', '2-1', '2-1', 'space', 0, false, null);

    this.assertEquals(find([wreck, replacement]), '5-100');
    this.assertEquals(find([wreck]), '5-90');
  });

  // Asked for before the sweep, answered after it.
  lateAnswerDoesNotBringTheWreckBackTest = new DTest('lateAnswerDoesNotBringTheWreckBackTest', async function() {
    const {gameState, structManager} = DestroyedStructTest.givenStructs([], DESTROYED_AT + 5);
    structManager.guildAPI = {getStruct: async () => DestroyedStructTest.makeStruct('5-90', WRECK)};

    this.assertEquals(await structManager.refreshStruct('5-90', MAP_TYPES.ALPHA_BASE, false, false), null);
    this.assertEquals(gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs['5-90'], undefined);
  });

  // The chain reports a cloaked attacker's reveal and death as one change.
  cloakedAttackerKilledByACounterIsDestroyedTest = new DTest('cloakedAttackerKilledByACounterIsDestroyedTest', async function() {
    const attacker = DestroyedStructTest.makeStruct('5-90', 151);
    const {gameState, structManager} = DestroyedStructTest.givenStructs([attacker], DESTROYED_AT);
    let targeting = true;
    gameState.actionBarLock = {
      isLocked: () => false,
      getActionSourceStruct: () => attacker,
      clearFromNotification: () => targeting = false,
    };
    structManager.refreshStruct = async () => DestroyedStructTest.makeStruct('5-90', 163);
    const seen = [];
    const types = [EVENTS.STRUCT_DESTROYED, EVENTS.CLEAR_ATTACK_TARGETS, EVENTS.REFRESH_ATTACK_TARGETS];
    const onEvent = event => {
      if (event.structId === '5-90' || event.mapId === 'wreck-test-map') seen.push(event.type);
    };
    types.forEach(type => window.addEventListener(type, onEvent));

    new StructListener(gameState, null, structManager).handleStructStatus('structs.planet.2-1', {
      category: 'struct_status', subject: 'structs.planet.2-1', detail: {struct_id: '5-90', status_old: 151, status: 163},
    });
    // Microtasks only: a timer would let other suites' leftovers fire.
    for (let turn = 0; turn < 20; turn++) {
      await Promise.resolve();
    }

    types.forEach(type => window.removeEventListener(type, onEvent));
    this.assertEquals(gameState.animations.length, 0);
    this.assertEquals(targeting, false);
    this.assertSetEquality(seen, types);
  });

  // Leaving stealth alive still plays its animation.
  decloakingStructStillAnimatesTest = new DTest('decloakingStructStillAnimatesTest', function() {
    const struct = DestroyedStructTest.makeStruct('5-90', 23);
    const {gameState, structManager} = DestroyedStructTest.givenStructs([struct], DESTROYED_AT);
    structManager.refreshStruct = async () => DestroyedStructTest.makeStruct('5-90', 7);

    new StructListener(gameState, null, structManager).handleStructStatus('structs.planet.2-1', {
      category: 'struct_status', subject: 'structs.planet.2-1', detail: {struct_id: '5-90', status_old: 23, status: 7},
    });

    this.assertEquals(gameState.animations.length, 1);
  });

  wreckIsNotATargetTest = new DTest('wreckIsNotATargetTest', function(params) {
    const {gameState, structManager} = DestroyedStructTest.givenStructs([], DESTROYED_AT);
    this.assertEquals(new AttackTargetUtil(gameState, structManager).isValidTarget(
      DestroyedStructTest.makeStruct('5-1', params.attacker),
      DestroyedStructTest.makeStruct('5-90', params.target, {owner: '1-2'}),
      ['space']
    ), params.expected);
  }, () => [
    {attacker: ONLINE, target: ONLINE, expected: true},
    {attacker: ONLINE, target: WRECK, expected: false},
    {attacker: WRECK, target: ONLINE, expected: false},
  ]);

  // A wreck is built and offline, like a struct that can be switched on.
  wreckTakesNoActionsTest = new DTest('wreckTakesNoActionsTest', function() {
    const {gameState} = DestroyedStructTest.givenStructs([], DESTROYED_AT);
    const actionBar = Object.create(ActionBarComponent.prototype);
    actionBar.gameState = gameState;
    actionBar.isKeyPlayerOverloaded = () => false;
    gameState.persistenceEnabled = true;
    const extractor = {hasPlanetaryMining: () => true, hasPlanetaryRefinery: () => false};
    const offline = DestroyedStructTest.makeStruct('5-1', STRUCT_STATUS_FLAGS.MATERIALIZED | STRUCT_STATUS_FLAGS.BUILT);
    const wreck = DestroyedStructTest.makeStruct('5-90', WRECK);

    this.assertEquals(actionBar.isActionAvailable(offline, 0, false, false), true);
    this.assertEquals(actionBar.isActionAvailable(wreck, 0, false, false), false);
    this.assertEquals(actionBar.getProductionCategory(offline, extractor), 'MINE');
    this.assertEquals(actionBar.getProductionCategory(wreck, extractor), null);
  });
}
