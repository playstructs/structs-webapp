import {DTest, DTestSuite} from "../framework/DTestFramework";
import {MenuPage} from "../framework/MenuPage";
import {MenuPageRouter} from "../framework/MenuPageRouter";
import {Ticker} from "../framework/Ticker";
import {PLANET_CARD_TYPES} from "../constants/PlanetCardTypes";

/**
 * Closing the menu forgets where the player was, so it always opens on the Fleet page.
 */
export class MenuResetTest extends DTestSuite {

  constructor() {
    super('MenuResetTest');
  }

  /**
   * Runs a test with its own router, storage and menu, recording each page shown.
   *
   * @param {function({router: MenuPageRouter, shown: string[], options: object[], isOpen: function(): boolean}): void} test
   */
  static withMenu(test) {
    const shared = {
      document: global.document,
      localStorage: global.localStorage,
      router: MenuPage.router,
      mapManager: MenuPage.mapManager,
      gameState: MenuPage.gameState,
      refresh: Ticker.refresh
    };
    const stored = new Map();
    const classes = new Set(['hidden']);
    const shown = [];
    const options = [];
    const controller = name => ({
      name,
      ...Object.fromEntries(['index', 'preview', 'transfer', 'profile'].map(page => [page, pageOptions => {
        shown.push(`${name}.${page}`);
        options.push(pageOptions);
      }]))
    });

    global.localStorage = {
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value)
    };
    global.document = {getElementById: () => ({
      classList: {add: name => classes.add(name), remove: name => classes.delete(name)}
    })};
    Ticker.refresh = () => {};
    MenuPage.mapManager = {showActiveMap: () => {}};
    MenuPage.gameState = {};
    MenuPage.router = new MenuPageRouter();
    ['Fleet', 'Guild', 'Account', 'Auth'].forEach(name => MenuPage.router.registerController(controller(name)));

    try {
      test({router: MenuPage.router, shown, options, isOpen: () => !classes.has('hidden')});
    } finally {
      Ticker.refresh = shared.refresh;
      MenuPage.mapManager = shared.mapManager;
      MenuPage.gameState = shared.gameState;
      MenuPage.router = shared.router;
      global.localStorage = shared.localStorage;
      global.document = shared.document;
    }
  }

  opensOnTheFleetPageTest = new DTest('opensOnTheFleetPageTest', function() {
    MenuResetTest.withMenu(({router, shown, isOpen}) => {
      router.goto('Fleet', 'index');
      router.goto('Guild', 'index');
      router.goto('Account', 'transfer', {recipient: '1-9'});
      const signal = router.navigationSignal;
      MenuPage.close();

      this.assertEquals(isOpen(), false);
      // What the closed page started carries on: a transfer isn't cancelled by closing the menu.
      this.assertEquals(signal.aborted, false);
      this.assertEquals(shown.length, 3);
      this.assertEquals(router.lastController, null);

      MenuPage.openAtStart();
      this.assertEquals(isOpen(), true);
      this.assertEquals(shown.at(-1), 'Fleet.index');
    });
  });

  opensOnTheFleetPageAfterBackgroundWorkTest = new DTest('opensOnTheFleetPageAfterBackgroundWorkTest', function() {
    MenuResetTest.withMenu(({router, shown}) => {
      router.goto('Account', 'transfer');
      MenuPage.close();
      // The transfer settles while the menu is closed, and shows its own page.
      router.goto('Account', 'index');

      MenuPage.openAtStart();
      this.assertEquals(shown.at(-1), 'Fleet.index');
    });
  });

  opensOwnMenuAfterAnotherPlayersProfileTest = new DTest('opensOwnMenuAfterAnotherPlayersProfileTest', function() {
    MenuResetTest.withMenu(({router, shown}) => {
      router.enablePreviewMode();
      router.goto('Account', 'profile', {playerId: '1-9'});
      MenuPage.open();
      MenuPage.close();

      MenuPage.openAtStart();
      this.assertEquals(shown.at(-1), 'Fleet.index');
      this.assertEquals(router.currentController, 'Fleet');
    });
  });

  reloadAfterClosingStartsOnTheFleetPageTest = new DTest('reloadAfterClosingStartsOnTheFleetPageTest', function() {
    MenuResetTest.withMenu(({router, shown}) => {
      router.goto('Fleet', 'preview', {planetId: '2-9'});
      MenuPage.close();

      // The reloaded page closes the menu before restoring what was saved.
      const reloaded = new MenuPageRouter();
      reloaded.controllers = router.controllers;
      MenuPage.router = reloaded;
      MenuPage.close();
      reloaded.restore('Fleet', 'index');
      this.assertEquals(shown.at(-1), 'Fleet.index');

      // Reloading with the menu still open keeps the page, as before.
      reloaded.goto('Fleet', 'preview', {planetId: '2-9'});
      const again = new MenuPageRouter();
      again.controllers = router.controllers;
      MenuPage.router = again;
      MenuPage.close();
      again.restore('Fleet', 'index');
      this.assertEquals(shown.at(-1), 'Fleet.preview');
    });
  });

  fleetCardsKeepProgressButNotQuestionsTest = new DTest('fleetCardsKeepProgressButNotQuestionsTest', function([option, value, kept]) {
    MenuResetTest.withMenu(({router, options}) => {
      router.goto('Fleet', 'index', {[option]: value});
      MenuPage.close();
      MenuPage.openAtStart();
      this.assertEquals(options.at(-1)[option], kept ? value : undefined);
    });
  }, function() {
    return [
      ['planetCardType', PLANET_CARD_TYPES.ALPHA_BASE_LOADING, true],
      ['planetCardType', PLANET_CARD_TYPES.ALPHA_BASE_ARRIVED, true],
      ['raidCardType', PLANET_CARD_TYPES.RAID_STARTED, true],
      ['planetCardType', PLANET_CARD_TYPES.ALPHA_BASE_DEPART, false],
      ['raidCardType', PLANET_CARD_TYPES.RAID_RETREAT, false]
    ];
  });
}
