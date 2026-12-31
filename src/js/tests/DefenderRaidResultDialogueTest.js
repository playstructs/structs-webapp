import {DTest, DTestSuite} from "../framework/DTestFramework";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {RAID_STATUS} from "../constants/RaidStatus";
import {NotificationDialogueSequenceFactory} from "../factories/NotificationDialogueSequenceFactory";
import {PlanetRaidStatusListener} from "../grass_listeners/PlanetRaidStatusListener";
import {KeyPlayer} from "../models/KeyPlayer";

export class DefenderRaidResultDialogueTest extends DTestSuite {

  constructor() {
    super('DefenderRaidResultDialogueTest');
  }

  namesTheAttackerTest = new DTest('namesTheAttackerTest', function(params) {
    const raider = Object.assign(Object.create(KeyPlayer.prototype), {id: params.id, player: params.player});
    const listener = new PlanetRaidStatusListener(
      {guildAPI: {}, keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: '1-1'}, [PLAYER_TYPES.PLANET_RAIDER]: raider}}, {}, {}, {}
    );

    let content = null;
    const factory = new NotificationDialogueSequenceFactory();
    listener.notificationDialogueSequenceFactory = {
      make: (...args) => {
        content = factory.make(...args).dialogueSequence[0].screenContent;
        return {start: () => {}};
      }
    };

    listener.raidEnded({detail: {status: RAID_STATUS.RAID_SUCCESSFUL, seized_ore: 3}});
    this.assertEquals(
      content.replace(/<[^>]+>/g, ''),
      `Defeat! Your Planetary Shield was depleted, allowing ${params.expected} to steal 3 Alpha Ore.`
    );

    listener.raidEnded({detail: {status: RAID_STATUS.ATTACKER_DEFEATED}});
    this.assertEquals(
      content.replace(/<[^>]+>/g, ''),
      `Victory! You successfully repelled an attack from ${params.expected}.`
    );
  }, () => [
    {id: '1-12345', player: {id: '1-12345', username: 'Abstrct', tag: 'OH'}, expected: '[OH]Abstrct (#1-12345)'},
    {id: '1-12345', player: {id: '1-12345', username: 'Abstrct', tag: null}, expected: 'Abstrct (#1-12345)'},
    {id: '1-12345', player: {id: '1-12345', username: null, tag: 'OH'}, expected: '[OH]PID# 1-12345'},
    {id: '1-12345', player: {id: '1-12345', username: 'Abstrct', tag: '<b>'}, expected: '[&lt;b&gt;]Abstrct (#1-12345)'},
    // The raider's details never loaded.
    {id: '1-12345', player: null, expected: 'PID# 1-12345'},
    // A new raid began, but the previous raider's details are still in place.
    {id: '1-12345', player: {id: '1-999', username: 'Previous', tag: 'OLD'}, expected: 'PID# 1-12345'},
    {id: '', player: null, expected: 'the enemy'},
  ]);
}
