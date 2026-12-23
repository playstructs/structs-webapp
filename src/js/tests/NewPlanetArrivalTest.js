import {DTest, DTestSuite} from "../framework/DTestFramework";
import {MenuPage} from "../framework/MenuPage";
import {GuildAPI} from "../api/GuildAPI";
import {NewPlanetListener} from "../grass_listeners/NewPlanetListener";
import {AuthManager} from "../managers/AuthManager";
import {MapManager} from "../managers/MapMananger";
import {StructManager} from "../managers/StructManager";
import {KeyPlayer} from "../models/KeyPlayer";
import {MAP_TYPES} from "../constants/MapConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";

const PLAYER_ID = '1-770';
const FLEET_ID = '9-770';
const COMMAND_SHIP_ID = '5-770';
const OLD_PLANET_ID = '2-770';
const NEW_PLANET_ID = '2-771';

const COMMAND_SHIP = {
  id: COMMAND_SHIP_ID, type: 1, owner: PLAYER_ID, location_type: 'fleet', location_id: FLEET_ID,
  operating_ambit: 'land', slot: 0, status: 7, health: 6, defending_struct_ids: '[]'
};

/**
 * The chain creates a new player's fleet and Command Ship in the block that
 * creates the first planet, and signup has asked for both just before that.
 */
export class NewPlanetArrivalTest extends DTestSuite {

  constructor() {
    super('NewPlanetArrivalTest');
  }

  /**
   * A player whose API answers come through a proxy that repeats the first
   * answer it got for a URL a number of times before asking again.
   *
   * @param {{fleet: object|null, structs: object[]}} chain what the API knows, changed by the test
   * @param {number} repeats
   * @return {object}
   */
  static given(chain, repeats) {
    const keyPlayers = {};
    Object.values(PLAYER_TYPES).forEach(playerType => {
      keyPlayers[playerType] = new KeyPlayer(playerType, true, MAP_TYPES.ALPHA_BASE);
    });
    const keyPlayer = keyPlayers[PLAYER_TYPES.PLAYER];
    keyPlayer.id = PLAYER_ID;
    keyPlayer.player = {id: PLAYER_ID, planet_id: null, fleet_id: null};

    const map = {};
    for (const name of ['Planet', 'Defender', 'DefenderFleet', 'Attacker', 'AttackerFleet', 'PlayerMapRole']) {
      map[`set${name}`] = value => map[name] = value;
    }
    const gameState = {
      keyPlayers,
      currentBlockHeight: 4796100,
      settings: {get: () => 5},
      structTypes: {getStructTypeById: () => ({is_command: true, type: 'Command Ship'})},
      alphaBaseMap: map,
      previewDefenderStructs: {},
      previewAttackerStructs: {},
    };

    const world = {gameState, keyPlayer, map, failures: 0, reads: 0, waits: []};
    const guildAPI = new GuildAPI();
    const held = new Map();
    guildAPI.ajax = {
      get: async url => {
        world.reads++;
        if (world.failures > 0) {
          world.failures--;
          throw new Error('unavailable');
        }
        const answer = held.get(url);
        if (answer && answer.repeats-- > 0) {
          return JSON.parse(answer.body);
        }
        const data = url.includes('/planet/') ? {id: NEW_PLANET_ID, undiscovered_ore: 5}
          : url.includes('/fleet/player/') ? chain.fleet
          : chain.structs;
        const body = JSON.stringify({success: true, errors: [], data});
        held.set(url, {body, repeats});
        return JSON.parse(body);
      }
    };
    const structManager = new StructManager(gameState, guildAPI, null);

    /** Reads the fleet and structs, as login() does. */
    world.logIn = async () => {
      keyPlayer.setFleet(await guildAPI.getFleetByPlayerId(PLAYER_ID));
      structManager.setStructs(PLAYER_TYPES.PLAYER, await structManager.readStructs(PLAYER_ID));
    };

    /**
     * Reports the new planet and waits for it to be shown.
     *
     * @return {Promise<{commandShipId: string|undefined, page: string}>} the ship
     * on the map's command tile as it was drawn
     */
    world.explore = () => new Promise(resolve => {
      const shown = {};
      const listener = new NewPlanetListener(gameState, guildAPI, new MapManager(gameState), structManager);
      listener.wait = async ms => {
        world.waits.push(ms);
        world.onWait?.(world.waits.length);
      };
      // Other suites' components still listen on the shared window, and drawing takes no time.
      const show = listener.show;
      listener.show = (...args) => {
        const sharedWindow = globalThis.window;
        globalThis.window = {dispatchEvent: () => true};
        try {
          show.apply(listener, args);
        } finally {
          globalThis.window = sharedWindow;
        }
      };
      const awaitLateArrival = listener.awaitLateArrival;
      listener.awaitLateArrival = (...args) => world.late = awaitLateArrival.apply(listener, args);
      const router = MenuPage.router;
      map.render = () => {
        shown.commandShipId = structManager.getStructByPositionAndPlayerId(
          PLAYER_ID, 'fleet', map.Defender.fleet_id, map.Planet.id, 'land', 0, true, map.DefenderFleet
        )?.id;
        if (shown.page) {
          return;
        }
        // Drawing and the redirect share one tick, so no other test sees this router.
        MenuPage.router = {goto: (controller, page) => shown.page = `${controller}/${page}`};
      };
      listener.redirectCallback = () => {
        MenuPage.router = router;
        resolve(shown);
      };
      listener.handler({
        category: 'player_consensus', subject: `structs.player.0-1.${PLAYER_ID}`, id: PLAYER_ID, planet_id: NEW_PLANET_ID
      });
    });

    return world;
  }

  newPlayerSeesTheirCommandShipTest = new DTest('newPlayerSeesTheirCommandShipTest', async function() {
    const chain = {fleet: null, structs: []};
    const world = NewPlanetArrivalTest.given(chain, 3);
    await world.logIn();

    chain.fleet = {id: FLEET_ID, owner: PLAYER_ID, location_id: NEW_PLANET_ID, status: 'onStation', command_struct: COMMAND_SHIP_ID};
    chain.structs = [COMMAND_SHIP];
    const shown = await world.explore();

    this.assertEquals(shown.commandShipId, COMMAND_SHIP_ID);
    this.assertArrayEquals(world.waits, [1000, 1000, 1000]);
    this.assertEquals(shown.page, 'Fleet/index');
    this.assertEquals(world.keyPlayer.player.fleet_id, FLEET_ID);
    this.assertEquals(world.keyPlayer.player.planet_id, NEW_PLANET_ID);
  });

  departingPlayerSeesTheirFleetArriveTest = new DTest('departingPlayerSeesTheirFleetArriveTest', async function() {
    const fleet = {id: FLEET_ID, owner: PLAYER_ID, location_id: OLD_PLANET_ID, status: 'onStation', command_struct: COMMAND_SHIP_ID};
    const chain = {fleet, structs: [COMMAND_SHIP]};
    const world = NewPlanetArrivalTest.given(chain, 3);
    await world.logIn();

    chain.fleet = {...fleet, location_id: NEW_PLANET_ID};
    this.assertEquals((await world.explore()).commandShipId, COMMAND_SHIP_ID);
  });

  fleetWithoutACommandShipIsNotWaitedForTest = new DTest('fleetWithoutACommandShipIsNotWaitedForTest', async function() {
    const world = NewPlanetArrivalTest.given({
      fleet: {id: FLEET_ID, owner: PLAYER_ID, location_id: NEW_PLANET_ID, status: 'onStation', command_struct: null}, structs: []
    }, 0);
    const shown = await world.explore();

    this.assertEquals(shown.commandShipId, undefined);
    this.assertEquals(world.reads, 3);
  });

  failedReadsAreTriedAgainTest = new DTest('failedReadsAreTriedAgainTest', async function() {
    const world = NewPlanetArrivalTest.given({
      fleet: {id: FLEET_ID, owner: PLAYER_ID, location_id: NEW_PLANET_ID, status: 'onStation', command_struct: COMMAND_SHIP_ID},
      structs: [COMMAND_SHIP]
    }, 0);
    world.failures = 6;
    this.assertEquals((await world.explore()).commandShipId, COMMAND_SHIP_ID);
    this.assertArrayEquals(world.waits, [2000, 4000]);
  });

  missingFleetDoesNotHoldThePlayerForeverTest = new DTest('missingFleetDoesNotHoldThePlayerForeverTest', async function() {
    const world = NewPlanetArrivalTest.given({fleet: null, structs: []}, 0);
    const shown = await world.explore();

    this.assertEquals(shown.page, 'Fleet/index');
    this.assertEquals(world.waits.filter(ms => ms === 1000).length, 14);

    // Nor does the page ask forever.
    await world.late;
    this.assertEquals(world.waits.filter(ms => ms === 15000).length, 40);
    this.assertEquals(world.reads, 3 * (15 + 40));
  });

  lateCommandShipShowsWithoutAReloadTest = new DTest('lateCommandShipShowsWithoutAReloadTest', async function() {
    const chain = {fleet: null, structs: []};
    const world = NewPlanetArrivalTest.given(chain, 0);
    world.onWait = waits => {
      if (waits === 14 + 3) {
        chain.fleet = {id: FLEET_ID, owner: PLAYER_ID, location_id: NEW_PLANET_ID, status: 'onStation', command_struct: COMMAND_SHIP_ID};
        chain.structs = [COMMAND_SHIP];
      }
    };
    const shown = await world.explore();
    this.assertEquals(shown.commandShipId, undefined);
    shown.page = 'where the player went next';
    await world.late;

    this.assertEquals(shown.commandShipId, COMMAND_SHIP_ID);
    this.assertEquals(shown.page, 'where the player went next');
    this.assertEquals(world.keyPlayer.player.fleet_id, FLEET_ID);
    this.assertEquals(world.waits.length, 14 + 3);
  });

  lateArrivalIsNotAwaitedOnAnotherPlanetTest = new DTest('lateArrivalIsNotAwaitedOnAnotherPlanetTest', async function() {
    const world = NewPlanetArrivalTest.given({fleet: null, structs: []}, 0);
    await world.explore();
    world.keyPlayer.player.planet_id = '2-772';
    await world.late;

    this.assertEquals(world.reads, 3 * 15);
  });

  signupStartsTheRefreshersOnArrivalTest = new DTest('signupStartsTheRefreshersOnArrivalTest', async function() {
    const listeners = [];
    const started = [];
    const authManager = Object.assign(Object.create(AuthManager.prototype), {
      gameState: {signupRequest: {}, signingAccount: {address: 'structs1test'}, thisGuild: {id: '0-1'}},
      initWallet: async () => {},
      walletManager: {createSignatureForProxyMessage: async () => 'signature'},
      guildAPI: {buildGuildMembershipJoinProxyMessage: () => '', signup: async () => ({success: true})},
      grassManager: {registerListener: listener => listeners.push(listener)},
      workRefresh: {start: () => started.push('work')},
      production: {start: () => started.push('production')},
    });
    await authManager.signup('mnemonic');

    this.assertEquals(started.length, 0);
    listeners.find(listener => listener.name === NewPlanetListener.NAME).redirectCallback();
    this.assertArrayEquals(started, ['work', 'production']);
  });
}
