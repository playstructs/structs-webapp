import {DTest, DTestSuite} from "../framework/DTestFramework";
import {MenuPage} from "../framework/MenuPage";
import {Pagination} from "../view_models/templates/partials/Pagination";
import {ScanResultsViewModel} from "../view_models/fleet/ScanResultsViewModel";
import {PublicLeaderboardPage} from "../view_models/sector_blitz/PublicLeaderboardPage";

/**
 * A new page of a list, or new search results, start at the top as soon as they are asked for.
 */
export class ScrollResetTest extends DTestSuite {

  constructor() {
    super('ScrollResetTest');
  }

  /**
   * Runs a test with the menu scrolled down over a map that is scrolled too.
   *
   * @param {function({menu: object, map: object, visited: object[]}): void} test
   */
  static withScrolledMenu(test) {
    const shared = {document: global.document, router: MenuPage.router};
    const map = {scrollTop: 900, parentElement: null};
    const menu = {scrollTop: 600, parentElement: map};
    const content = {scrollTop: 0, parentElement: menu};
    const visited = [];

    global.document = {getElementById: id => ({
      [MenuPage.screenBodyId]: menu,
      [MenuPage.pageTemplateContentId]: content
    })[id] ?? null};
    MenuPage.router = {goto: (controller, page, options) => visited.push({page, options, scrollTop: menu.scrollTop})};

    try {
      test({menu, map, visited});
    } finally {
      global.document = shared.document;
      MenuPage.router = shared.router;
    }
  }

  pagingStartsAtTheTopTest = new DTest('pagingStartsAtTheTopTest', function() {
    ScrollResetTest.withScrolledMenu(({map, visited}) => {
      new Pagination(1, 100, 300, 'scan', 'Fleet', 'scanResults', {min_ore: 1}).goto(2);
      this.assertEquals(visited[0].options.page, 2);
      // Before the next page is even asked for, and without moving the map.
      this.assertEquals(visited[0].scrollTop, 0);
      this.assertEquals(map.scrollTop, 900);
    });
  });

  raidSearchStartsAtTheTopTest = new DTest('raidSearchStartsAtTheTopTest', function() {
    ScrollResetTest.withScrolledMenu(({menu, map}) => {
      const loading = () => new Promise(() => {});
      new ScanResultsViewModel({}, {raidSearch: loading, raidSearchCount: loading}, null, null, null, null, {page: 1}).render();
      this.assertEquals(menu.scrollTop, 0);
      this.assertEquals(map.scrollTop, 900);
    });
  });

  publicLeaderboardPagingStartsAtTheTopTest = new DTest('publicLeaderboardPagingStartsAtTheTopTest', function() {
    const sharedWindow = global.window;
    const scrolls = [];
    global.window = {
      location: {search: '', pathname: '/sector-blitz'},
      history: {pushState: () => {}},
      scrollTo: (x, y) => scrolls.push([x, y])
    };
    try {
      const page = new PublicLeaderboardPage({dataset: {}}, null);
      page.load = async () => {};
      page.gotoPage('players', 2);
      this.assertEquals(JSON.stringify(scrolls), '[[0,0]]');
    } finally {
      global.window = sharedWindow;
    }
  });
}
