import {DTest, DTestSuite} from "../framework/DTestFramework";
import {Ticker} from "../framework/Ticker";
import {TickerFeed} from "../view_models/components/hud/TickerFeed";
import {ENERGY_USAGE_MODES, EnergyUsageComponent} from "../view_models/components/EnergyUsageComponent";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {EVENTS} from "../constants/Events";

class FakeClassList {
  constructor() {
    this.names = new Set();
  }

  add(...names) {
    names.forEach(name => this.names.add(name));
  }

  remove(...names) {
    names.forEach(name => this.names.delete(name));
  }

  contains(name) {
    return this.names.has(name);
  }

  toggle(name, force) {
    const on = force === undefined ? !this.names.has(name) : force;
    on ? this.names.add(name) : this.names.delete(name);
    return on;
  }
}

class FakeElement {
  constructor() {
    this.children = [];
    this.parent = null;
    this.classList = new FakeClassList();
    this.attributes = {};
    this.textContent = '';
    this.innerHTML = '';
    this.textChild = null;
  }

  set className(value) {
    this.classList = new FakeClassList();
    value.split(/\s+/).filter(Boolean).forEach(name => this.classList.add(name));
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  appendChild(child) {
    child.parent = this;
    this.children.push(child);
  }

  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter(child => child !== this);
    }
  }

  // Ticker lines only ever query their own text span.
  querySelector() {
    this.textChild ??= new FakeElement();
    return this.textChild;
  }
}

class ManualTimers {
  constructor() {
    this.now = 0;
    this.pending = [];
    this.nextId = 1;
  }

  setTimeout(callback, delay) {
    const id = this.nextId++;
    this.pending.push({id, at: this.now + delay, callback});
    return id;
  }

  clearTimeout(id) {
    this.pending = this.pending.filter(timer => timer.id !== id);
  }

  advance(ms) {
    const until = this.now + ms;
    for (;;) {
      const due = this.pending.filter(timer => timer.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) {
        break;
      }
      this.pending = this.pending.filter(timer => timer !== due);
      this.now = due.at;
      due.callback();
    }
    this.now = until;
  }
}

function makeTicker() {
  const timers = new ManualTimers();
  const state = {blocked: false};
  const doc = {createElement: () => new FakeElement()};
  const parent = new FakeElement();
  const ticker = new Ticker({doc, timers, isBlocked: () => state.blocked}).mount(parent);
  const texts = () => ticker.container.children.map(line => line.textChild.textContent);
  return {ticker, timers, state, texts};
}

export class TickerTest extends DTestSuite {

  constructor() {
    super('TickerTest');
  }

  linesFadeAfterSixSecondsOverTwoTest = new DTest('linesFadeAfterSixSecondsOverTwoTest', function() {
    const {ticker, timers, texts} = makeTicker();
    this.assertEquals(ticker.container.classList.contains('hidden'), true);

    ticker.push({text: '+1 Alpha Ore'});
    this.assertEquals(ticker.container.classList.contains('hidden'), false);

    timers.advance(5999);
    this.assertEquals(ticker.lines[0].element.classList.contains('sui-mod-hidden'), false);

    timers.advance(1);
    this.assertEquals(ticker.lines[0].element.classList.contains('sui-mod-hidden'), true);
    this.assertArrayEquals(texts(), ['+1 Alpha Ore']);

    timers.advance(2000);
    this.assertArrayEquals(texts(), []);
    this.assertEquals(ticker.container.classList.contains('hidden'), true);
  });

  eachLineHasItsOwnTimerTest = new DTest('eachLineHasItsOwnTimerTest', function() {
    const {ticker, timers, texts} = makeTicker();
    ticker.push({text: 'first'});
    timers.advance(3000);
    ticker.push({text: 'second'});

    timers.advance(5000); // 8s: the first has faded and gone; the second fades at 9s
    this.assertArrayEquals(texts(), ['second']);
    timers.advance(3000); // 11s: the second has faded and gone
    this.assertArrayEquals(texts(), []);
  });

  aFifthLineRemovesTheOldestAtOnceTest = new DTest('aFifthLineRemovesTheOldestAtOnceTest', function() {
    const {ticker, texts} = makeTicker();
    ['one', 'two', 'three', 'four', 'five'].forEach(text => ticker.push({text}));

    this.assertArrayEquals(texts(), ['two', 'three', 'four', 'five']);
    this.assertEquals(ticker.lines.length, Ticker.MAX_LINES);
  });

  linesWaitWhileTheMapIsCoveredTest = new DTest('linesWaitWhileTheMapIsCoveredTest', function() {
    const {ticker, timers, state, texts} = makeTicker();
    state.blocked = true;
    ticker.push({text: 'How to Play: Structs Basics'});

    timers.advance(60000);
    this.assertArrayEquals(texts(), ['How to Play: Structs Basics']);

    state.blocked = false;
    ticker.refresh();
    timers.advance(5999);
    this.assertArrayEquals(texts(), ['How to Play: Structs Basics']);
    timers.advance(2001);
    this.assertArrayEquals(texts(), []);
  });

  coveringTheMapRestartsAWaitingLineTest = new DTest('coveringTheMapRestartsAWaitingLineTest', function() {
    const {ticker, timers, state, texts} = makeTicker();
    ticker.push({text: 'Deployed'});
    timers.advance(4000);

    state.blocked = true;
    ticker.refresh();
    timers.advance(10000);
    this.assertArrayEquals(texts(), ['Deployed']);

    state.blocked = false;
    ticker.refresh();
    timers.advance(6000);
    this.assertEquals(ticker.lines[0].fading, true);
  });

  textIsNotParsedAsHtmlTest = new DTest('textIsNotParsedAsHtmlTest', function() {
    const {ticker} = makeTicker();
    ticker.push({iconHTML: '<i class="sui-icon sui-icon-alpha-ore"></i>', text: '<b>bold</b>'});

    const line = ticker.container.children[0];
    this.assertEquals(line.textChild.textContent, '<b>bold</b>');
    this.assertEquals(line.innerHTML.includes('<b>'), false);
  });

  mapCoveredReadsTheDomTest = new DTest('mapCoveredReadsTheDomTest', function(params) {
    const elements = {};
    for (const [id, hidden] of Object.entries(params.hidden)) {
      const element = new FakeElement();
      if (hidden) {
        element.classList.add('hidden');
      }
      elements[id] = element;
    }
    this.assertEquals(Ticker.isMapCovered({getElementById: id => elements[id] ?? null}), params.covered);
  }, () => [
    {hidden: {'notification-dialogue': true, 'menu-page-layout': true, 'loading-screen': true, 'hud-container': false}, covered: false},
    {hidden: {'notification-dialogue': false, 'menu-page-layout': true, 'loading-screen': true, 'hud-container': false}, covered: true},
    {hidden: {'notification-dialogue': true, 'menu-page-layout': false, 'loading-screen': true, 'hud-container': false}, covered: true},
    {hidden: {'notification-dialogue': true, 'menu-page-layout': true, 'loading-screen': false, 'hud-container': false}, covered: true},
    {hidden: {'notification-dialogue': true, 'menu-page-layout': true, 'loading-screen': true, 'hud-container': true}, covered: true},
  ]);

  feedReportsGainsNotTheFirstValueTest = new DTest('feedReportsGainsNotTheFirstValueTest', function() {
    const player = {ore: 3, alpha: '10'};
    const gameState = {keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: '1-101', player}}};
    const lines = [];
    const feed = new TickerFeed(gameState, {push: line => lines.push(line.text), spriteHTML: () => '<sprite>'});
    const ore = {type: EVENTS.ORE_COUNT_CHANGED, playerType: PLAYER_TYPES.PLAYER};
    const alpha = {type: EVENTS.ALPHA_COUNT_CHANGED, playerType: PLAYER_TYPES.PLAYER};

    feed.onOreCountChanged(ore);              // baseline
    player.ore = 4;
    feed.onOreCountChanged(ore);              // +1
    player.ore = 1;
    feed.onOreCountChanged(ore);              // spent: no line
    player.ore = 2;
    feed.onOreCountChanged({...ore, playerType: PLAYER_TYPES.RAID_ENEMY});
    feed.onAlphaCountChanged(alpha);          // baseline
    player.alpha = '12';
    feed.onAlphaCountChanged(alpha);          // +2
    feed.onStructBuilt({struct: {owner: '1-101', type: 14}});
    feed.onStructBuilt({struct: {owner: '1-999', type: 14}});

    this.assertArrayEquals(lines, ['+1 Alpha Ore', '+2 Alpha Matter', 'Deployed']);
  });

  feedBaselineResetsOnLoginTest = new DTest('feedBaselineResetsOnLoginTest', function() {
    const player = {ore: 3, alpha: '0'};
    const gameState = {keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: '1-101', player}}};
    const lines = [];
    const feed = new TickerFeed(gameState, {push: line => lines.push(line.text)});

    feed.onOreCountChanged({playerType: PLAYER_TYPES.PLAYER});
    player.ore = 50;            // a reconnect brought the real balance
    feed.resetBaselines();
    feed.onOreCountChanged({playerType: PLAYER_TYPES.PLAYER});

    this.assertEquals(lines.length, 0);
    this.assertEquals(TickerFeed.wholeAmount('90071992547409931'), 90071992547409931n);
  });

  netEnergyReadoutTest = new DTest('netEnergyReadoutTest', function(params) {
    const player = {
      getTotalCapacity: () => params.capacity,
      getTotalLoad: () => params.load,
      isOverloaded: () => params.load > params.capacity,
    };
    const gameState = {keyPlayers: {[PLAYER_TYPES.PLAYER]: {player}}};
    const component = new EnergyUsageComponent(gameState, 'hud-energy-usage', ENERGY_USAGE_MODES.NET);
    const {value, unit} = component.getNetEnergy();

    this.assertEquals(value, params.value);
    this.assertEquals(unit, params.unit);
    this.assertEquals(component.renderHTML().indexOf('<i ') < component.renderHTML().indexOf('energy-usage-net'), true);
  }, () => [
    {capacity: 50000, load: 42370, value: '+7.63', unit: 'kw'},
    {capacity: 42370, load: 50000, value: '-7.63', unit: 'kw'},
    {capacity: 500, load: 500, value: '+0', unit: 'w'},
  ]);
}
