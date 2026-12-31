import {DTest, DTestSuite} from "../framework/DTestFramework";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {SUICheatsheet} from "../sui/SUICheatsheet";
import {ActionBarComponent} from "../view_models/components/hud/ActionBarComponent";
import {ShieldStatusComponent} from "../view_models/components/ShieldStatusComponent";

/**
 * Covers the accent color of cheatsheets: red when opened from something that
 * belongs to an enemy, and the player's color otherwise.
 */
export class CheatsheetThemeTest extends DTestSuite {

  constructor() {
    super('CheatsheetThemeTest');
  }

  /**
   * Opens a cheatsheet without waiting out the long press.
   *
   * @param {string|null} theme the closest theme set on or around the trigger
   * @param {string[]} initialClasses left over from the previously shown cheatsheet
   * @return {Set<string>} the classes of the cheatsheet shown
   */
  static whenCheatsheetIsOpened(theme, initialClasses = []) {
    const classes = new Set(initialClasses);
    const cheatsheetElm = {
      classList: {add: name => classes.add(name), remove: name => classes.delete(name)}
    };
    const triggerElm = {
      dataset: {suiCheatsheet: 'deploy'},
      closest: selector => selector === '[data-sui-theme]' && theme ? {dataset: {suiTheme: theme}} : null,
      getBoundingClientRect: () => ({})
    };

    const cheatsheet = new SUICheatsheet();
    cheatsheet.setContentBuilder({build: () => ''});
    cheatsheet.util = {positionBestFitFixed: () => {}};

    const originalSetTimeout = global.setTimeout;
    const originalDocument = global.document;
    global.setTimeout = callback => callback();
    global.document = {body: {appendChild: () => {}}};
    try {
      cheatsheet.pointerPressed(cheatsheetElm, triggerElm);
    } finally {
      global.setTimeout = originalSetTimeout;
      global.document = originalDocument;
      SUICheatsheet.cheatsheetWasShown = false;
    }

    return classes;
  }

  cheatsheetTakesTheThemeAroundItsTriggerTest = new DTest('cheatsheetTakesTheThemeAroundItsTriggerTest', function(params) {
    const classes = CheatsheetThemeTest.whenCheatsheetIsOpened(params.theme, params.initialClasses);

    this.assertEquals([...classes].join(' '), params.expected);
  }, function() {
    return [
      {theme: 'enemy', initialClasses: ['sui-theme-player'], expected: 'sui-theme-enemy'},
      {theme: 'player', initialClasses: ['sui-theme-enemy'], expected: 'sui-theme-player'},
      {theme: null, initialClasses: ['sui-theme-enemy'], expected: 'sui-theme-player'},
    ];
  });

  triggersCarryTheirOwnersThemeTest = new DTest('triggersCarryTheirOwnersThemeTest', function(params) {
    const expected = `data-sui-theme="${params.expected}"`;
    const gameState = {keyPlayers: {}};

    const shieldStatus = new ShieldStatusComponent(gameState, params.playerType, 'shield');
    this.assertEquals(shieldStatus.renderHTML().includes(expected), true);

    const actionBar = new ActionBarComponent(
      gameState, null, null, null, null, null, params.playerType, 'left', 'action-bar'
    );
    actionBar.renderPortraitChunkHTML = () => '';
    this.assertEquals(actionBar.renderHTML().includes(expected), true);
  }, function() {
    return [
      {playerType: PLAYER_TYPES.PLAYER, expected: 'player'},
      {playerType: PLAYER_TYPES.RAID_ENEMY, expected: 'enemy'},
      {playerType: PLAYER_TYPES.PLANET_RAIDER, expected: 'enemy'},
    ];
  });
}
