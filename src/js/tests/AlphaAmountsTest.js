import {DTest, DTestSuite} from "../framework/DTestFramework";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {PlanetCardBuilder} from "../builders/PlanetCardBuilder";
import {AccountRecipientSearchResults} from "../view_models/account/AccountRecipientSearchResults";
import {AccountRecipientViewModel} from "../view_models/account/AccountRecipientViewModel";
import {AccountTransactionHistory} from "../view_models/account/AccountTransactionHistory";
import {ScanResultsViewModel} from "../view_models/fleet/ScanResultsViewModel";
import {MemberRosterViewModel} from "../view_models/guild/MemberRosterViewModel";
import {ReactorViewModel} from "../view_models/guild/ReactorViewModel";

/**
 * Alpha and ore read as grams, and energy as watts, on every screen, both when
 * it is drawn and after it updates itself.
 */
export class AlphaAmountsTest extends DTestSuite {

  constructor() {
    super('AlphaAmountsTest');
  }

  static gameState() {
    return {
      thisGuild: {id: '0-1'},
      keyPlayers: {
        [PLAYER_TYPES.PLAYER]: {id: '1-1', player: {ore: 3}, planet: {undiscovered_ore: 2}},
        [PLAYER_TYPES.RAID_ENEMY]: {id: '1-2', player: {ore: 1070}, planet: {undiscovered_ore: 4}},
      },
    };
  }

  /**
   * @param {string} html
   * @return {string[]} the amounts the player reads, in order
   */
  static amounts(html) {
    return html.replace(/<[^>]+>/g, '').match(/[\d.,]+[A-Za-z]*g\b/g) ?? [];
  }

  /**
   * @param {function(Object<string, {innerHTML: string}>): void} test given every element looked up, by ID
   */
  static withElements(test) {
    const shared = global.document;
    const elements = {};
    global.document = {getElementById: id => elements[id] ??= {innerHTML: '', classList: {toggle: () => {}}}};
    try {
      test(elements);
    } finally {
      global.document = shared;
    }
  }

  listsShowGramsTest = new DTest('listsShowGramsTest', function() {
    const gameState = AlphaAmountsTest.gameState();
    const player = {id: '1-2', alpha: 1259};
    const scan = new ScanResultsViewModel(gameState, null, null, null, null, null, {});

    for (const [html, expected] of [
      [new AccountRecipientSearchResults(gameState, null).renderAlphaHTML(player), '1.25kg'],
      [new AccountRecipientViewModel(gameState, null).renderAlphaHTML(player), '1.25kg'],
      [new MemberRosterViewModel(gameState, null).renderAlphaHTML(player), '1.25kg'],
      [new AccountTransactionHistory(gameState, null, 1).renderTransactionHTML({id: '7', action: 'sent', amount: 2}), '2g'],
      [scan.renderResourcesHTML({undiscovered_ore: 5, ore: 1070}), '5g,1.07kg'],
    ]) {
      this.assertEquals(AlphaAmountsTest.amounts(html).join(), expected);
    }
  });

  planetCardUpdatesKeepGramsTest = new DTest('planetCardUpdatesKeepGramsTest', function() {
    AlphaAmountsTest.withElements(elements => {
      const builder = new PlanetCardBuilder(AlphaAmountsTest.gameState());
      const card = {undiscoveredOreId: 'undiscovered', alphaOreId: 'ore', deployedStructsId: 'structs'};
      builder.configureAlphaBaseCardCounterUpdateHandlers(card);

      card.undiscoveredOreUpdateHandler({playerType: PLAYER_TYPES.PLAYER});
      card.alphaOreUpdateHandler({playerType: PLAYER_TYPES.PLAYER});

      this.assertEquals(AlphaAmountsTest.amounts(elements['undiscovered-value'].innerHTML).join(), '2g');
      this.assertEquals(AlphaAmountsTest.amounts(elements['ore-value'].innerHTML).join(), '3g');
    });
  });

  // The unit is markup, so the page's own refresh has to write it as markup.
  reactorUpdatesKeepUnitsTest = new DTest('reactorUpdatesKeepUnitsTest', function() {
    AlphaAmountsTest.withElements(elements => {
      const page = new ReactorViewModel(AlphaAmountsTest.gameState(), {});
      page.canManage = () => true;
      page.infusion = {
        fuel_p: '1500000', defusing_p: '0', join_infusion_minimum_p: '1234500000', power_p: '1440000', preview_commission: '0.04'
      };
      page.updateValues();

      const shown = id => AlphaAmountsTest.amounts(elements[`${id}-value`].innerHTML).join();
      this.assertEquals(shown(page.alphaInfusedId), '1.5g');
      this.assertEquals(shown(page.defusingId), '0g');
      this.assertEquals(shown(page.guildMinimumId), '1.23kg');
      this.assertEquals(elements[`${page.totalSupplyId}-value`].innerHTML, '1.44<small class="sui-unit">kw</small>');
      this.assertEquals(elements[`${page.commissionId}-value`].innerHTML, '4%');
    });
  });
}
