import {DTest, DTestSuite} from "../framework/DTestFramework";
import {KeyPlayerShieldChangeStatusListener} from "../grass_listeners/KeyPlayerShieldChangeStatusListener";
import {PlanetRaidStatusListener} from "../grass_listeners/PlanetRaidStatusListener";
import {RaidStatusListener} from "../grass_listeners/RaidStatusListener";
import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {RAID_STATUS} from "../constants/RaidStatus";

/**
 * Hashing runs in the background, so a change in what the chain accepts has to
 * reach it as the change arrives, whatever the player has open.
 */
export class RaidWorkReconcileTest extends DTestSuite {

  constructor() {
    super('RaidWorkReconcileTest');
  }

  /**
   * @param {function(): void} fn
   * @return {number} how many times the work list was asked for
   */
  static reconciliations(fn) {
    let count = 0;
    const dispatchEvent = window.dispatchEvent;
    window.dispatchEvent = event => {
      if (event.type === EVENTS.TASK_CMD_RECONCILE) count++;
      return true;
    };
    try {
      fn();
    } finally {
      window.dispatchEvent = dispatchEvent;
    }
    return count;
  }

  /**
   * @param {string} playerType whose planet the shield is on
   * @param {object} message
   * @return {{asked: number, shield: object}}
   */
  static whenShieldChanges(playerType, message) {
    const shield = {planetary_shield: 100, block_start_raid: 900};
    const keyPlayer = {id: '1-2', planetShieldInfo: shield, getPlanetId: () => '2-2', setPlanetShieldHealth: () => {}, isRaidDependent: () => false};
    const listener = new KeyPlayerShieldChangeStatusListener({currentBlockHeight: 1000, keyPlayers: {[playerType]: keyPlayer}}, playerType);
    const asked = RaidWorkReconcileTest.reconciliations(() => listener.handler({subject: 'structs.planet.2-2.1-2', ...message}));
    return {asked, shield};
  }

  /**
   * Ends a raid without closing the result shown for it.
   *
   * @param {function(new:object, object, object, object, object)} Listener
   * @return {{asked: number, isResultOpen: boolean}}
   */
  static whenRaidEnds(Listener) {
    const keyPlayer = {id: '1-1', planetRaidInfo: {planet_id: '2-1'}, getPlanetId: () => '2-1'};
    const listener = new Listener({guildAPI: {}, keyPlayers: {[PLAYER_TYPES.PLAYER]: keyPlayer, [PLAYER_TYPES.RAID_ENEMY]: keyPlayer}}, {}, {}, {});
    let isResultOpen = false;
    listener.notificationDialogueSequenceFactory = {make: () => ({start: () => { isResultOpen = true; }})};
    const asked = RaidWorkReconcileTest.reconciliations(() => listener.raidEnded({
      detail: {status: RAID_STATUS.RAID_SUCCESSFUL, fleet_id: '9-1', planet_id: '2-1'}
    }));
    return {asked, isResultOpen};
  }

  raidedShieldChangeReachesTheProofTest = new DTest('raidedShieldChangeReachesTheProofTest', function() {
    const {asked, shield} = RaidWorkReconcileTest.whenShieldChanges(
      PLAYER_TYPES.RAID_ENEMY, {category: 'shield_change', detail: {planetary_shield: 175}}
    );
    this.assertEquals(asked, 1);
    this.assertEquals(shield.planetary_shield, 175);
  });

  raidReopeningReachesTheProofTest = new DTest('raidReopeningReachesTheProofTest', function() {
    const {asked} = RaidWorkReconcileTest.whenShieldChanges(
      PLAYER_TYPES.RAID_ENEMY, {category: 'block_raid_start', detail: {block_start_raid: 1000}}
    );
    this.assertEquals(asked, 1);
  });

  // Nobody here is hashing against the player's own shield.
  ownShieldChangeAsksForNothingTest = new DTest('ownShieldChangeAsksForNothingTest', function() {
    const {asked} = RaidWorkReconcileTest.whenShieldChanges(
      PLAYER_TYPES.PLAYER, {category: 'shield_change', detail: {planetary_shield: 175}}
    );
    this.assertEquals(asked, 0);
  });

  heldProofsGoOutBeforeTheResultIsClosedTest = new DTest('heldProofsGoOutBeforeTheResultIsClosedTest', function() {
    for (const Listener of [PlanetRaidStatusListener, RaidStatusListener]) {
      const {asked, isResultOpen} = RaidWorkReconcileTest.whenRaidEnds(Listener);
      this.assertEquals(isResultOpen, true);
      this.assertEquals(asked, 1);
    }
  });
}
