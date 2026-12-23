import {DTest, DTestSuite} from "../framework/DTestFramework";
import {StructManager} from "../managers/StructManager";
import {ActionBarComponent} from "../view_models/components/hud/ActionBarComponent";
import {PLAYER_TYPES} from "../constants/PlayerTypes";

/**
 * The chain refuses to turn on a struct its owner lacks the energy to run, so
 * its switch is greyed out as it is without the charge.
 */
export class PanelSwitchEnergyTest extends DTestSuite {

  constructor() {
    super('PanelSwitchEnergyTest');
  }

  /**
   * @param {{online?: boolean, load?: number, charged?: boolean, blocker?: string}} given
   * @return {{state: string, canToggle: boolean, sent: number}} the switch, and how many activations a press of it sends
   */
  static givenSwitch({online = false, load = 0, charged = true, blocker = ''}) {
    const gameState = {
      keyPlayers: {[PLAYER_TYPES.PLAYER]: {player: {capacity: 100, connection_capacity: 50, load: 25, structs_load: load}}},
      actionBarLock: {setCurrentAction: () => {}, setActionSourceStruct: () => {}, run: action => action()},
    };
    let sent = 0;
    const signing = {queueMsgStructActivate: () => { sent++; }};
    const actionBar = new ActionBarComponent(
      gameState, signing, new StructManager(gameState, null, null), null, null, null, PLAYER_TYPES.PLAYER, 'left', 'energy-action-bar'
    );
    actionBar.isActionAvailable = (struct, charge, mustBeOnline) => mustBeOnline ? online : !online && charged;
    actionBar.getProductionCategory = () => blocker ? 'MINE' : null;
    actionBar.getProduction = () => ({activation_blocker: blocker});
    const struct = {id: '5-1', isOnline: () => online};
    const structType = {activate_charge: 1, passive_draw: 25};
    const {state, canToggle} = actionBar.getPanelSwitchState(struct, structType);
    actionBar.activateStruct(struct, structType);
    return {state, canToggle, sent};
  }

  enoughEnergyLeavesTheSwitchUsableTest = new DTest('enoughEnergyLeavesTheSwitchUsableTest', function() {
    const {state, canToggle, sent} = PanelSwitchEnergyTest.givenSwitch({load: 100});
    this.assertEquals(state, 'off');
    this.assertEquals(canToggle, true);
    this.assertEquals(sent, 1);
  });

  tooLittleEnergyGreysTheSwitchOutTest = new DTest('tooLittleEnergyGreysTheSwitchOutTest', function() {
    const {state, canToggle, sent} = PanelSwitchEnergyTest.givenSwitch({load: 101});
    this.assertEquals(state, 'disabled');
    this.assertEquals(canToggle, false);
    this.assertEquals(sent, 0);
  });

  tooLittleChargeStillGreysTheSwitchOutTest = new DTest('tooLittleChargeStillGreysTheSwitchOutTest', function() {
    this.assertEquals(PanelSwitchEnergyTest.givenSwitch({charged: false}).state, 'disabled');
  });

  // Turning a struct off frees energy, so it never needs any.
  onlineStructCanAlwaysBeTurnedOffTest = new DTest('onlineStructCanAlwaysBeTurnedOffTest', function() {
    const {state, canToggle} = PanelSwitchEnergyTest.givenSwitch({online: true, load: 150});
    this.assertEquals(state, 'on');
    this.assertEquals(canToggle, true);
  });
}
