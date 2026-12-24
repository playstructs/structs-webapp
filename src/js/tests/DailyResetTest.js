import {DTest, DTestSuite} from "../framework/DTestFramework";
import {BlockListener} from "../grass_listeners/BlockListener";
import {GameState} from "../models/GameState";
import {StructManager} from "../managers/StructManager";
import {EVENTS} from "../constants/Events";
import {MAP_TYPES} from "../constants/MapConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";

/**
 * Extractors and refineries go offline at midnight UTC without an event, so the
 * reset is told from the chain's own block times.
 */
export class DailyResetTest extends DTestSuite {

  constructor() {
    super('DailyResetTest');
  }

  /**
   * @param {string[]} times block times, in the order the blocks arrive
   * @return {number[]} the heights at which the reset was announced
   */
  static whenBlocksArrive(times) {
    const gameState = {currentBlockHeight: 0, setCurrentBlockHeight(height) { this.currentBlockHeight = height; }};
    const listener = new BlockListener(gameState);
    const resets = [];
    const dispatchEvent = window.dispatchEvent;
    window.dispatchEvent = event => {
      if (event.type === EVENTS.DAILY_RESET) resets.push(gameState.currentBlockHeight);
      return true;
    };
    try {
      times.forEach((time, i) => listener.handler({subject: 'consensus', category: 'block', height: i + 1, updated_at: time}));
    } finally {
      window.dispatchEvent = dispatchEvent;
    }
    return resets;
  }

  firstBlockOfTheDayAnnouncesTheResetTest = new DTest('firstBlockOfTheDayAnnouncesTheResetTest', function() {
    this.assertArrayEquals(DailyResetTest.whenBlocksArrive([
      '2026-12-23T23:59:57.572047847Z', '2026-12-23T23:59:59.1Z', '2026-12-24T00:00:00.6Z', '2026-12-24T00:00:02.2Z'
    ]), [3]);
  });

  joiningAfterTheResetAnnouncesNothingTest = new DTest('joiningAfterTheResetAnnouncesNothingTest', function() {
    this.assertArrayEquals(DailyResetTest.whenBlocksArrive(['2026-12-24T00:00:00.6Z', '2026-12-24T00:00:02.2Z']), []);
  });

  // A device clock that is wrong must not move the chain's deadlines.
  blocksSetTheClockTest = new DTest('blocksSetTheClockTest', function() {
    const blockTime = Date.parse('2026-12-23T23:59:59.1Z');
    const clock = Object.assign(Object.create(GameState.prototype), {
      currentBlockTime: null, lastBlockAt: Date.now(), save: () => {},
      keyPlayers: Object.fromEntries(Object.values(PLAYER_TYPES).map(playerType => [playerType, {}])),
    });
    this.assertEquals(Math.abs(clock.getChainTime() - Date.now()) < 1000, true);

    const dispatchEvent = window.dispatchEvent;
    window.dispatchEvent = () => true;
    try {
      new BlockListener(clock).handler({subject: 'consensus', category: 'block', height: 7, updated_at: '2026-12-23T23:59:59.1Z'});
    } finally {
      window.dispatchEvent = dispatchEvent;
    }
    this.assertEquals(clock.currentBlockTime, blockTime);
    // Ten seconds on, as the difference between two readings of the same device clock.
    clock.lastBlockAt -= 10000;
    const elapsed = clock.getChainTime() - blockTime;
    this.assertEquals(elapsed >= 10000 && elapsed < 11000, true);
  });

  otherPlayersOnlineRigsAreReadAgainTest = new DTest('otherPlayersOnlineRigsAreReadAgainTest', function() {
    const struct = (id, type, online = true) => ({id, type, isOnline: () => online});
    const structManager = new StructManager({
      structTypes: {getStructTypeById: type => ({hasPlanetaryMining: () => type === 'extractor', hasPlanetaryRefinery: () => type === 'refinery'})},
      keyPlayers: {
        [PLAYER_TYPES.PLAYER]: {planetMapType: MAP_TYPES.ALPHA_BASE, structs: {'5-1': struct('5-1', 'extractor')}},
        [PLAYER_TYPES.RAID_ENEMY]: {planetMapType: MAP_TYPES.RAID, structs: {
          '5-2': struct('5-2', 'extractor'), '5-3': struct('5-3', 'refinery'),
          '5-4': struct('5-4', 'refinery', false), '5-5': struct('5-5', 'tank'),
        }},
        [PLAYER_TYPES.PLANET_RAIDER]: {planetMapType: '', structs: {}},
      },
    }, null, null);
    const read = [];
    structManager.refreshStruct = async (id, mapType) => { read.push(`${id}@${mapType}`); };

    structManager.refreshOthersOreRigs();

    this.assertArrayEquals(read, [`5-2@${MAP_TYPES.RAID}`, `5-3@${MAP_TYPES.RAID}`]);
  });
}
