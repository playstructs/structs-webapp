import {DTest, DTestSuite} from "../framework/DTestFramework";
import {StructListener} from "../grass_listeners/StructListener";
import {DestroyedStructManager} from "../managers/DestroyedStructManager";
import {PreviewStructManager} from "../managers/PreviewStructManager";
import {RaidManager} from "../managers/RaidManager";
import {StructManager} from "../managers/StructManager";
import {GameState} from "../models/GameState";
import {KeyPlayer} from "../models/KeyPlayer";
import {Struct} from "../models/Struct";
import {AttackTargetUtil} from "../util/AttackTargetUtil";
import {ActionBarComponent} from "../view_models/components/hud/ActionBarComponent";
import {MapStructHUDLayerComponent} from "../view_models/components/map/MapStructHUDLayerComponent";
import {MapStructLayerComponent} from "../view_models/components/map/MapStructLayerComponent";
import {MapTileSelectionComponent} from "../view_models/components/map/MapTileSelectionComponent";
import {RefreshAttackTargetsEvent} from "../events/RefreshAttackTargetsEvent";
import {EVENTS} from "../constants/Events";
import {MAP_COL_DIVIDER, MAP_TYPES} from "../constants/MapConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {STRUCT_ACTIONS, STRUCT_STATUS_FLAGS} from "../constants/StructConstants";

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
      actionBarLock: {isLocked: () => false, getCurrentAction: () => '', getActionSourceStruct: () => null},
      animations,
      animationEventQueue: {isPlaying: false, enqueue: event => animations.push(event), isStructAnimating: () => false},
      removeStruct: GameState.prototype.removeStruct,
      removePendingBuild: () => {},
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
      const classes = new Set();
      return {
        classList: {add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name)},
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
      getElementById: id => {
        const tile = tiles[names.indexOf(id)];
        const matches = selector => selector.endsWith('.mod-invalid-selection')
          ? tile.classList.contains('mod-invalid-selection')
          : selector.endsWith('[data-struct-id^="5"]') && tile.getAttribute('data-struct-id').startsWith('5');
        return {querySelector: () => tile, querySelectorAll: selector => matches(selector) ? [tile] : []};
      },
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

  // The copies loaded for a preview are never updated, so a ship that was alive
  // in one must not turn up on the raid map after it has been destroyed there.
  previewCopiesStayOffTheLiveMapsTest = new DTest('previewCopiesStayOffTheLiveMapsTest', function() {
    const onPlanet = {location_type: 'planet', location_id: '2-1'};
    const wreck = DestroyedStructTest.makeStruct('5-90', WRECK, onPlanet);
    const world = DestroyedStructTest.givenStructs([wreck], DESTROYED_AT + 5);
    world.gameState.previewDefenderStructs = {'5-90': DestroyedStructTest.makeStruct('5-90', ONLINE, onPlanet)};
    world.gameState.previewAttackerStructs = {'5-91': DestroyedStructTest.makeStruct('5-91', ONLINE, {...onPlanet, slot: 1})};
    const preview = new PreviewStructManager(world.gameState, null, null);
    preview.isCommandStruct = () => false;
    const at = (manager, slot) => manager.getStructByPositionAndPlayerId('1-1', 'planet', '2-1', '2-1', 'space', slot, false, null);
    const manager = new DestroyedStructManager(world.gameState, world.structManager);
    manager.track(PLAYER_TYPES.PLAYER, wreck);

    this.assertEquals(preview.getStructById('5-90').isDestroyed(), false);
    DestroyedStructTest.withMapLayers(world, '5-90', () => manager.sweep());

    this.assertEquals(world.structManager.getStructById('5-90'), null);
    this.assertEquals(world.structManager.getStructById('5-91'), null);
    this.assertEquals(at(world.structManager, 0), null);
    this.assertEquals(at(preview, 0).id, '5-90');
    this.assertEquals(at(preview, 1).id, '5-91');
  });

  // A raider who has gone home can sell a ship, which nothing reports here, and be raided in turn.
  endedRaidLeavesNoShipsBehindTest = new DTest('endedRaidLeavesNoShipsBehindTest', async function() {
    for (const [playerType, clear, load] of [
      [PLAYER_TYPES.PLANET_RAIDER, 'clearPlanetRaidData', 'loadPlanetRaiderData'],
      [PLAYER_TYPES.RAID_ENEMY, 'clearRaidData', 'loadRaidEnemyData']
    ]) {
      const {gameState, structManager} = DestroyedStructTest.givenStructs([], DESTROYED_AT);
      const ship = () => DestroyedStructTest.makeStruct('5-95', ONLINE, {owner: '1-95'});
      const participant = gameState.keyPlayers[playerType];
      participant.id = '1-95';
      participant.setStructs([ship()]);
      this.assertEquals(structManager.getStructById('5-95').owner, '1-95');

      // A load that is still waiting for its answers when the raid ends.
      let answer;
      const answered = new Promise(resolve => answer = resolve);
      const late = value => () => answered.then(() => value);
      structManager.guildAPI = {
        getPlayer: late({id: '1-95'}), getPlayerLastActionBlockHeight: late(1), getPlanet: late({id: '2-95'}),
        getPlanetaryShieldInfo: late({}), getFleetByPlayerId: late({id: '9-95'}), getStructsByPlayerId: late([ship()])
      };
      const loading = new RaidManager(gameState, structManager.guildAPI, null, null, structManager)[load]();

      Object.assign(gameState, {save: () => {}, setRaidPlanetRaidInfo: () => {}});
      // Other suites' shield components still listen on the shared window.
      gameState.keyPlayers[PLAYER_TYPES.PLAYER].setPlanetShieldHealth = () => {};
      GameState.prototype[clear].call(gameState);
      this.assertEquals(structManager.getStructById('5-95'), null);
      answer();
      await loading;

      this.assertEquals(structManager.getStructById('5-95'), null);
      this.assertEquals(participant.player, null);
    }
  });

  // Asked for before the sweep, answered after it.
  lateAnswerDoesNotBringTheWreckBackTest = new DTest('lateAnswerDoesNotBringTheWreckBackTest', async function() {
    const {gameState, structManager} = DestroyedStructTest.givenStructs([], DESTROYED_AT + 5);
    structManager.guildAPI = {getStruct: async () => DestroyedStructTest.makeStruct('5-90', WRECK)};

    this.assertEquals(await structManager.refreshStruct('5-90', MAP_TYPES.ALPHA_BASE, false, false), null);
    this.assertEquals(gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs['5-90'], undefined);
  });

  /**
   * @param {object} world
   * @return {function(Struct|null): void[]} one per read made, each answering it
   */
  static holdAnswers({structManager}) {
    const answers = [];
    structManager.guildAPI = {
      getStruct: () => new Promise(resolve => answers.push(resolve)),
      getStructsByPlayerId: () => new Promise(resolve => answers.push(resolve)),
    };
    return answers;
  }

  // Read while it was alive, answered once a replacement is in its slot.
  lateLivingAnswerDoesNotBringTheShipBackTest = new DTest('lateLivingAnswerDoesNotBringTheShipBackTest', async function() {
    for (const [all, swept] of [[false, true], [false, false], [true, true], [true, false]]) {
      const world = DestroyedStructTest.givenStructs([DestroyedStructTest.makeStruct('5-90', ONLINE)], DESTROYED_AT);
      const {gameState, structManager} = world;
      const structs = gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs;
      // Other tests draw on the shared window while this one waits.
      gameState[MAP_TYPES.ALPHA_BASE] = {mapId: 'late-answer-map'};
      const answers = DestroyedStructTest.holdAnswers(world);
      const refresh = () => structManager.refreshStruct('5-90', MAP_TYPES.ALPHA_BASE, false, false);

      const early = all
        ? structManager.readStructs('1-1').then(answer => {
          structManager.setStructs(PLAYER_TYPES.PLAYER, answer);
          return structManager.getStructById('5-90');
        })
        : refresh();
      const afterDeath = refresh();
      answers[1](DestroyedStructTest.makeStruct('5-90', WRECK));
      await afterDeath;
      this.assertEquals(structs['5-90'].isDestroyed(), true);

      if (swept) {
        delete structs['5-90'];
        structs['5-100'] = DestroyedStructTest.makeStruct('5-100', ONLINE);
      }
      const drawn = [];
      const onEvent = event => { if (event.mapId === 'late-answer-map') drawn.push(event.structId); };
      window.addEventListener(EVENTS.UPDATE_TILE_STRUCT_ID, onEvent);
      const living = DestroyedStructTest.makeStruct('5-90', ONLINE);
      answers[0](all ? [living] : living);
      const answer = await early;
      window.removeEventListener(EVENTS.UPDATE_TILE_STRUCT_ID, onEvent);

      this.assertEquals(answer?.isDestroyed() ?? null, swept ? null : true);
      this.assertEquals(Object.keys(structs).join(), swept ? '5-100' : '5-90');
      this.assertEquals(swept ? drawn.length : 0, 0);
    }
  });

  /**
   * Destroys a struct the way the chain reports it, with a sweeper listening.
   *
   * @param {object} world
   * @param {string} structId
   * @param {number} statusOld
   * @param {number} status
   * @return {{manager: DestroyedStructManager, stop: function(): void}}
   */
  static reportDestroyed({gameState, structManager}, structId, statusOld, status) {
    const manager = new DestroyedStructManager(gameState, structManager);
    const track = event => {
      if (event.structId === structId) manager.track(event.playerType, structManager.getStructById(structId));
    };
    window.addEventListener(EVENTS.TRACK_DESTROYED_STRUCT, track);
    new StructListener(gameState, null, structManager).handleStructStatus('structs.planet.2-1', {
      category: 'struct_status', subject: 'structs.planet.2-1', block_height: DESTROYED_AT,
      detail: {struct_id: structId, status_old: statusOld, status},
    });
    return {manager, stop: () => window.removeEventListener(EVENTS.TRACK_DESTROYED_STRUCT, track)};
  }

  // The first read after a destruction can be answered once the slot is free.
  wreckIsClearedWithoutAnAnswerInTimeTest = new DTest('wreckIsClearedWithoutAnAnswerInTimeTest', async function() {
    for (const [answer, sweptFirst] of [[null, false], [null, true], [WRECK, false], [WRECK, true]]) {
      const world = DestroyedStructTest.givenStructs([DestroyedStructTest.makeStruct('5-190', ONLINE)], DESTROYED_AT);
      const {gameState, structManager} = world;
      const structs = gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs;
      gameState[MAP_TYPES.ALPHA_BASE] = {mapId: 'late-wreck-map'};
      structManager.getMapIdByPlayerTypeAndStruct = () => 'late-wreck-map';
      const answers = DestroyedStructTest.holdAnswers(world);
      const cleared = [];
      const onClear = event => { if (event.mapId === 'late-wreck-map') cleared.push(event.structId); };
      window.addEventListener(EVENTS.CLEAR_STRUCT_TILE, onClear);

      const {manager, stop} = DestroyedStructTest.reportDestroyed(world, '5-190', ONLINE, WRECK);
      gameState.currentBlockHeight = DESTROYED_AT + 4;
      manager.sweep();
      this.assertEquals(Object.keys(structs).join(), '5-190');
      this.assertEquals(structs['5-190'].destroyed_block, DESTROYED_AT);

      gameState.currentBlockHeight = DESTROYED_AT + 5;
      structs['5-200'] = DestroyedStructTest.makeStruct('5-200', ONLINE);
      if (sweptFirst) manager.sweep();
      answers[0](answer && DestroyedStructTest.makeStruct('5-190', answer));
      for (let turn = 0; turn < 20; turn++) {
        await Promise.resolve();
      }
      this.assertEquals(Object.keys(structs).join(), '5-200');
      manager.sweep();
      stop();
      window.removeEventListener(EVENTS.CLEAR_STRUCT_TILE, onClear);

      // Naming the wreck leaves a tile that shows the replacement alone.
      this.assertEquals(cleared.length > 0 && cleared.every(id => id === '5-190'), true);
      this.assertEquals(Object.keys(structs).join(), '5-200');
    }
  });

  // The chain keeps a cancelled build in its slot as long as it does a wreck.
  cancelledBuildHoldsItsSlotTest = new DTest('cancelledBuildHoldsItsSlotTest', async function() {
    const building = STRUCT_STATUS_FLAGS.MATERIALIZED;
    const cancelled = building | STRUCT_STATUS_FLAGS.DESTROYED;
    const world = DestroyedStructTest.givenStructs([DestroyedStructTest.makeStruct('5-290', building)], DESTROYED_AT);
    const {gameState, structManager} = world;
    const structs = gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs;
    gameState[MAP_TYPES.ALPHA_BASE] = {mapId: 'cancel-map'};
    structManager.getMapIdByPlayerTypeAndStruct = () => 'cancel-map';
    const ended = [];
    gameState.removePendingBuild = (tileType, ambit, slot) => ended.push(`${ambit}${slot}`);
    const answers = DestroyedStructTest.holdAnswers(world);
    const seen = [];
    const onEvent = event => {
      if (event.structId === '5-290' || event.pid === '5-290') seen.push(event.type);
    };
    const types = [EVENTS.TASK_CMD_KILL, EVENTS.CLEAR_STRUCT_TILE];
    types.forEach(type => window.addEventListener(type, onEvent));
    const slotTaken = () => !!structManager.getStructIdByPositionAndPlayerId(
      '1-1', 'fleet', '9-1', '2-1', 'space', 0, false, {location_id: '2-1'}
    );

    const early = structManager.refreshStruct('5-290', MAP_TYPES.ALPHA_BASE, false, false);
    const {manager, stop} = DestroyedStructTest.reportDestroyed(world, '5-290', building, cancelled);
    this.assertEquals(seen.join(), EVENTS.TASK_CMD_KILL);
    this.assertEquals(ended.join(), 'SPACE0');
    // The type can be built again elsewhere at once.
    this.assertEquals(structManager.getDeploymentBlockerBuildLimitReached({id: 2, build_limit: 1}), '');

    // Asked for while it was still being built.
    answers[0](DestroyedStructTest.makeStruct('5-290', building));
    this.assertEquals((await early).status, cancelled);

    gameState.currentBlockHeight = DESTROYED_AT + 4;
    manager.sweep();
    this.assertEquals(slotTaken(), true);
    gameState.currentBlockHeight = DESTROYED_AT + 5;
    manager.sweep();
    this.assertEquals(slotTaken(), false);
    this.assertEquals(seen.join(), types.join());
    stop();
    types.forEach(type => window.removeEventListener(type, onEvent));
    this.assertEquals(Object.keys(structs).length, 0);
  });

  // A list waits for the reads made with it, and plenty can happen meanwhile.
  lateListKeepsWhatHappenedSinceTest = new DTest('lateListKeepsWhatHappenedSinceTest', async function() {
    const world = DestroyedStructTest.givenStructs([
      DestroyedStructTest.makeStruct('5-90', ONLINE),
      DestroyedStructTest.makeStruct('5-91', ONLINE, {slot: 1}),
      DestroyedStructTest.makeStruct('5-93', ONLINE, {slot: 3}),
      DestroyedStructTest.makeStruct('5-95', ONLINE, {owner: '1-9'}),
    ], DESTROYED_AT);
    const {gameState, structManager} = world;
    const keyPlayer = gameState.keyPlayers[PLAYER_TYPES.PLAYER];
    gameState[MAP_TYPES.ALPHA_BASE] = {mapId: 'late-list-map'};
    const answers = DestroyedStructTest.holdAnswers(world);
    const refresh = async (structId, answer) => {
      const read = structManager.refreshStruct(structId, MAP_TYPES.ALPHA_BASE, false, false);
      answers.pop()(answer);
      await read;
    };

    const reading = structManager.readStructs('1-1');
    answers.pop()(['5-90', '5-91', '5-93', '5-94'].map((id, slot) => DestroyedStructTest.makeStruct(id, ONLINE, {slot})));
    const list = await reading;

    await refresh('5-90', DestroyedStructTest.makeStruct('5-90', WRECK));
    await refresh('5-91', null);
    await refresh('5-92', DestroyedStructTest.makeStruct('5-92', ONLINE, {slot: 2}));
    // Reported, but not read again yet.
    structManager.markDestroyed('5-93', DESTROYED_AT);
    structManager.setStructs(PLAYER_TYPES.PLAYER, list);

    this.assertEquals(Object.keys(keyPlayer.structs).sort().join(), '5-90,5-92,5-93,5-94');
    this.assertEquals(keyPlayer.structs['5-90'].status, WRECK);
    this.assertEquals(keyPlayer.structs['5-93'].isDestroyed(), true);
    this.assertEquals(keyPlayer.structs['5-94'].isOnline(), true);
  });

  // Built and switched on are reported back to back, and only the first ends the build.
  overtakenAnswerStillEndsItsBuildTest = new DTest('overtakenAnswerStillEndsItsBuildTest', async function() {
    const world = DestroyedStructTest.givenStructs([], DESTROYED_AT);
    const {gameState, structManager} = world;
    const ended = [];
    gameState.removePendingBuild = (tileType, ambit, slot) => ended.push(`${ambit}${slot}`);
    const answers = DestroyedStructTest.holdAnswers(world);

    const built = structManager.refreshStruct('5-90', MAP_TYPES.ALPHA_BASE, true, false);
    const online = structManager.refreshStruct('5-90', MAP_TYPES.ALPHA_BASE, false, false);
    answers[1](DestroyedStructTest.makeStruct('5-90', ONLINE));
    await online;
    this.assertEquals(ended.length, 0);
    answers[0](DestroyedStructTest.makeStruct('5-90', ONLINE & ~STRUCT_STATUS_FLAGS.ONLINE));

    this.assertEquals((await built).isOnline(), true);
    this.assertEquals(ended.join(), 'SPACE0');
    this.assertEquals(gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs['5-90'].isOnline(), true);
  });

  sweepUpdatesTheDeployedCountTest = new DTest('sweepUpdatesTheDeployedCountTest', function() {
    const wreck = DestroyedStructTest.makeStruct('5-90', WRECK);
    const world = DestroyedStructTest.givenStructs([wreck, DestroyedStructTest.makeStruct('5-91', ONLINE, {slot: 1})], DESTROYED_AT + 5);
    const manager = new DestroyedStructManager(world.gameState, world.structManager);
    manager.track(PLAYER_TYPES.PLAYER, wreck);
    const counts = [];
    const onCount = event => counts.push(world.structManager.getStructCountByPlayerType(event.playerType));

    DestroyedStructTest.withMapLayers(world, '5-90', () => {
      window.addEventListener(EVENTS.STRUCT_COUNT_CHANGED, onCount);
      manager.sweep();
    });

    this.assertEquals(counts.join(), '1+0');
  });

  // A tile stayed marked as undefendable after its wreck made way for a new ship.
  defendMarkersFollowTheTileTest = new DTest('defendMarkersFollowTheTileTest', function() {
    const ship = DestroyedStructTest.makeStruct('5-90', ONLINE);
    const world = DestroyedStructTest.givenStructs([ship], DESTROYED_AT + 5);
    world.gameState.actionBarLock.getCurrentAction = () => STRUCT_ACTIONS.DEFENSE_SET;
    const manager = new DestroyedStructManager(world.gameState, world.structManager);

    DestroyedStructTest.withMapLayers(world, '5-90', tiles => {
      const isMarked = () => tiles[0].classList.contains('mod-invalid-selection');
      const refresh = () => window.dispatchEvent(new RefreshAttackTargetsEvent('wreck-test-map'));

      refresh();
      this.assertEquals(isMarked(), false);

      ship.addStatusFlag(STRUCT_STATUS_FLAGS.DESTROYED);
      ship.destroyed_block = DESTROYED_AT;
      refresh();
      this.assertEquals(isMarked(), true);

      manager.track(PLAYER_TYPES.PLAYER, ship);
      manager.sweep();
      this.assertEquals(isMarked(), false);
    });
  });

  // The chain reports a cloaked attacker's reveal and death as one change.
  cloakedAttackerKilledByACounterIsDestroyedTest = new DTest('cloakedAttackerKilledByACounterIsDestroyedTest', async function() {
    const attacker = DestroyedStructTest.makeStruct('5-90', 151);
    const {gameState, structManager} = DestroyedStructTest.givenStructs([attacker], DESTROYED_AT);
    let targeting = true;
    gameState.actionBarLock = {
      isLocked: () => false,
      getCurrentAction: () => targeting ? STRUCT_ACTIONS.ATTACK_PRIMARY_WEAPON : '',
      getActionSourceStruct: () => targeting ? attacker : null,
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
    // Nothing has been read back yet, and it already can't act.
    this.assertEquals(targeting, false);
    this.assertEquals(attacker.isDestroyed(), true);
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
