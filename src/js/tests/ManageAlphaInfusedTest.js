import {DTest, DTestSuite} from "../framework/DTestFramework";
import {ManageAlphaViewModel} from "../view_models/guild/ManageAlphaViewModel";
import {GuildIndexViewModel} from "../view_models/guild/GuildIndexViewModel";
import {AccountProfileViewModel} from "../view_models/account/AccountProfileViewModel";
import {PLAYER_TYPES} from "../constants/PlayerTypes";

/**
 * Covers the add button on Manage Alpha when the player already has alpha
 * infused. It used to be capped at the wallet balance alone, so a player with
 * 4 alpha infused and 3 in their wallet could not add any.
 */
export class ManageAlphaInfusedTest extends DTestSuite {

  constructor() {
    super('ManageAlphaInfusedTest');
  }

  // The server leaves the amount out when it can't confirm what the player's vault holds.
  unconfirmedAmountIsLeftBlankTest = new DTest('unconfirmedAmountIsLeftBlankTest', async function() {
    const gameState = {keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: '1-1', player: {}}}, thisGuild: {}};
    for (const [fuel, onGuildTab, onProfile] of [[null, '', ''], ['0', '0 Alpha Infused', '0'], ['12', '12 Alpha Infused', '12']]) {
      this.assertEquals(new GuildIndexViewModel(gameState, null).renderAlphaInfused(fuel), onGuildTab);

      const profile = new AccountProfileViewModel(gameState, {
        getInfusionByPlayerId: async () => ({fuel}),
        getPlayerOreStats: async () => ({}),
        getPlayerPlanetsCompleted: async () => 0,
        getPlayerRaidsLaunched: async () => 0,
      }, '1-1');
      await profile.fetchPageData();
      this.assertEquals(profile.alphaInfused, onProfile);
    }
  });

  static createElement() {
    const classSet = new Set();
    return {
      disabled: false,
      innerText: '',
      innerHTML: '',
      classList: {
        add: (name) => classSet.add(name),
        remove: (name) => classSet.delete(name),
        contains: (name) => classSet.has(name)
      }
    };
  }

  /**
   * @param {number|string} infusedAlpha as the API returns it
   * @param {number} walletAlpha
   * @return {{viewModel: ManageAlphaViewModel, addBtn: object}}
   */
  static givenManageAlpha(infusedAlpha, walletAlpha) {
    const addBtn = ManageAlphaInfusedTest.createElement();
    const elements = {'manage-alpha-add': addBtn};
    const other = ManageAlphaInfusedTest.createElement();

    global.document = {
      getElementById: (id) => elements[id] ?? other,
      querySelector: () => other
    };

    const gameState = {
      currentBlockHeight: 4796000,
      thisGuild: {join_infusion_minimum: 0, default_commission: 0},
      keyPlayers: {[PLAYER_TYPES.PLAYER]: {player: {alpha: walletAlpha}}}
    };
    const viewModel = new ManageAlphaViewModel(gameState, null, null, {fuel: infusedAlpha});
    const fuel = BigInt(Math.round(Number(infusedAlpha) * 1000000));
    viewModel.state = {height:'4796000',fuel,funds:BigInt(walletAlpha)*1000000n,ownerPower:fuel,
      minimum:0n,ratio:1n,commission:'0',source:'vault',
      positions:[{address:'vault',fuel,available:fuel,ownerPower:fuel}]};
    viewModel.ready = true;
    viewModel.targetFuel = fuel;

    return {viewModel, addBtn};
  }

  canAddWalletAlphaOnTopOfInfusedAlphaTest = new DTest('canAddWalletAlphaOnTopOfInfusedAlphaTest', function() {
    const {viewModel, addBtn} = ManageAlphaInfusedTest.givenManageAlpha('4', 3);

    viewModel.postToggleRender();

    this.assertEquals(addBtn.disabled, false);
  });

  canAddBackSubtractedInfusedAlphaTest = new DTest('canAddBackSubtractedInfusedAlphaTest', function() {
    const {viewModel, addBtn} = ManageAlphaInfusedTest.givenManageAlpha('4', 0);
    viewModel.targetFuel = 3000000n;

    viewModel.postToggleRender();

    this.assertEquals(addBtn.disabled, false);
  });

  addStopsAtInfusedPlusWalletAlphaTest = new DTest('addStopsAtInfusedPlusWalletAlphaTest', function() {
    const {viewModel, addBtn} = ManageAlphaInfusedTest.givenManageAlpha('4', 3);
    viewModel.targetFuel = 7000000n;

    viewModel.postToggleRender();

    this.assertEquals(addBtn.disabled, true);
    this.assertEquals(viewModel.canTarget(7000000n), true);
    this.assertEquals(viewModel.canTarget(7000001n), false);
  });

  // A string fuel would otherwise turn the save check into "4" !== 4.
  unchangedInfusionHidesSaveTest = new DTest('unchangedInfusionHidesSaveTest', function() {
    const {viewModel} = ManageAlphaInfusedTest.givenManageAlpha('4', 3);

    this.assertEquals(viewModel.canSave(), false);
    this.assertEquals(viewModel.targetDisplay(), '4');
  });

  // Half an Alpha used to be hidden, and left behind for good at a target of zero.
  fractionIsShownAndCanBeWithdrawnTest = new DTest('fractionIsShownAndCanBeWithdrawnTest', function() {
    const {viewModel} = ManageAlphaInfusedTest.givenManageAlpha('1.5', 0);
    const shown = [viewModel.targetDisplay()];

    while (viewModel.nextDown() !== null) {
      viewModel.targetFuel = viewModel.nextDown();
      shown.push(viewModel.targetDisplay());
    }

    this.assertEquals(shown.join(), '1.5,0.5,0');
    this.assertEquals(viewModel.canSave(), true);
    viewModel.targetFuel = viewModel.nextUp();
    this.assertEquals(viewModel.targetDisplay(), '0.5');
  });

  // Unlike a zero minimum, one the fraction would break still holds.
  minimumStillLimitsWithdrawalTest = new DTest('minimumStillLimitsWithdrawalTest', function() {
    const {viewModel} = ManageAlphaInfusedTest.givenManageAlpha('2.5', 0);
    viewModel.state.minimum = 1000000n;
    viewModel.targetFuel = viewModel.nextDown();

    this.assertEquals(viewModel.targetDisplay(), '1.5');
    this.assertEquals(viewModel.nextDown(), null);
  });
}
