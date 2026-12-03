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
    const {ticker, timers, texts} = makeTicker();
    ['one', 'two', 'three', 'four', 'five'].forEach(text => ticker.push({text}));
    timers.advance(4 * Ticker.REVEAL_GAP_MS);

    this.assertArrayEquals(texts(), ['two', 'three', 'four', 'five']);
    this.assertEquals(ticker.lines.length, Ticker.MAX_LINES);
  });

  linesWaitingBehindTheMenuAreCappedTest = new DTest('linesWaitingBehindTheMenuAreCappedTest', function() {
    const {ticker, timers, state, texts} = makeTicker();
    state.blocked = true;
    for (let n = 1; n <= 12; n++) {
      ticker.push({text: `+${n}g Alpha Ore`});
    }
    this.assertEquals(ticker.queue.length, Ticker.MAX_LINES);

    state.blocked = false;
    ticker.refresh();
    timers.advance(3 * Ticker.REVEAL_GAP_MS);
    // Only the latest four, then nothing more to replay.
    this.assertArrayEquals(texts(), ['+9g Alpha Ore', '+10g Alpha Ore', '+11g Alpha Ore', '+12g Alpha Ore']);
    this.assertEquals(ticker.queue.length, 0);
  });

  linesArrivingTogetherComeInOneAtATimeTest = new DTest('linesArrivingTogetherComeInOneAtATimeTest', function() {
    const {ticker, timers, texts} = makeTicker();
    ['Objectives Updated', 'Codex: First Contact', 'Field Generator Unlocked'].forEach(text => ticker.push({text}));

    this.assertArrayEquals(texts(), ['Objectives Updated']);
    timers.advance(Ticker.REVEAL_GAP_MS - 1);
    this.assertArrayEquals(texts(), ['Objectives Updated']);
    timers.advance(1);
    this.assertArrayEquals(texts(), ['Objectives Updated', 'Codex: First Contact']);
    timers.advance(Ticker.REVEAL_GAP_MS);
    this.assertArrayEquals(texts(), ['Objectives Updated', 'Codex: First Contact', 'Field Generator Unlocked']);

    // A line soon after the last one still keeps the gap; one much later shows at once.
    ticker.push({text: 'Deployed'});
    this.assertEquals(texts().length, 3);
    timers.advance(Ticker.REVEAL_GAP_MS);
    this.assertEquals(texts().at(-1), 'Deployed');
    timers.advance(1000);
    ticker.push({text: '+1g Alpha Ore'});
    this.assertEquals(texts().at(-1), '+1g Alpha Ore');
  });

  aStatusLineIsNotStackedTwiceTest = new DTest('aStatusLineIsNotStackedTwiceTest', function() {
    const {ticker, timers, state, texts} = makeTicker();
    const updated = {text: 'Objectives Updated', status: true};
    // A veteran's first load: catch-up, then the objectives after the intro, both behind its dialogue.
    state.blocked = true;
    ticker.push(updated);
    ticker.push({text: 'Codex: First Contact'});
    ticker.push(updated);
    // Events are never merged.
    ticker.push({text: '+1g Alpha Ore'});
    ticker.push({text: '+1g Alpha Ore'});

    state.blocked = false;
    ticker.refresh();
    timers.advance(4 * Ticker.REVEAL_GAP_MS);
    this.assertArrayEquals(texts(), ['Objectives Updated', 'Codex: First Contact', '+1g Alpha Ore', '+1g Alpha Ore']);

    // Still on screen: not again. Once it has faded, it can be.
    ticker.push(updated);
    this.assertEquals(ticker.queue.length, 0);
    timers.advance(Ticker.SHOW_MS);
    ticker.push(updated);
    timers.advance(Ticker.REVEAL_GAP_MS);
    this.assertEquals(texts().at(-1), 'Objectives Updated');
  });

  linesWaitWhileTheMapIsCoveredTest = new DTest('linesWaitWhileTheMapIsCoveredTest', function() {
    const {ticker, timers, state, texts} = makeTicker();
    state.blocked = true;
    ticker.push({text: 'How to Play: Structs Basics'});
    ticker.push({text: 'Objectives Updated'});

    // Not shown, and not expiring, while the player cannot see it.
    timers.advance(60000);
    this.assertArrayEquals(texts(), []);

    state.blocked = false;
    ticker.refresh();
    this.assertArrayEquals(texts(), ['How to Play: Structs Basics']);
    timers.advance(Ticker.REVEAL_GAP_MS);
    this.assertArrayEquals(texts(), ['How to Play: Structs Basics', 'Objectives Updated']);
    // Each gets its full 6 seconds plus the 2 second fade from when it appeared.
    timers.advance(5999 - Ticker.REVEAL_GAP_MS);
    this.assertArrayEquals(texts(), ['How to Play: Structs Basics', 'Objectives Updated']);
    timers.advance(2001);
    this.assertArrayEquals(texts(), ['Objectives Updated']);
    timers.advance(Ticker.REVEAL_GAP_MS);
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

  textHTMLIsShownWhenGivenTest = new DTest('textHTMLIsShownWhenGivenTest', function() {
    const {ticker} = makeTicker();
    ticker.push({text: '+1g Alpha Ore', textHTML: '+1<small class="sui-unit">g</small> Alpha Ore'});

    const line = ticker.container.children[0];
    this.assertEquals(line.textChild.innerHTML, '+1<small class="sui-unit">g</small> Alpha Ore');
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

    this.assertArrayEquals(lines, ['+1g Alpha Ore', '+2g Alpha Matter', 'Deployed']);

    // Large gains use the next unit up, truncated; the display shows the unit in small type.
    let shown = null;
    feed.push = line => { lines.push(line.text); shown = line.textHTML; };
    player.alpha = '1262';
    feed.onAlphaCountChanged(alpha);
    this.assertEquals(lines.at(-1), '+1.25kg Alpha Matter');
    this.assertEquals(shown, '+1.25<small class="sui-unit">kg</small> Alpha Matter');
  });

  feedTakesTheFirstValueAfterAReconnectAsTheBaselineTest = new DTest('feedTakesTheFirstValueAfterAReconnectAsTheBaselineTest', function() {
    const player = {ore: 3, alpha: '10'};
    const gameState = {keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: '1-101', player}}};
    const lines = [];
    const feed = new TickerFeed(gameState, {push: line => lines.push(line.text)});
    const send = (type, extra = {}) => window.dispatchEvent(Object.assign(new CustomEvent(type), extra));
    const ore = () => send(EVENTS.ORE_COUNT_CHANGED, {playerType: PLAYER_TYPES.PLAYER});
    const alpha = () => send(EVENTS.ALPHA_COUNT_CHANGED, {playerType: PLAYER_TYPES.PLAYER});

    // Other suites' components still listen on window and look up their elements.
    const getElementById = document.getElementById;
    document.getElementById = () => null;
    feed.start();
    try {
      send(EVENTS.LOGIN_COMPLETE);
      send(EVENTS.GRASS_CONNECTED);    // the first connect: not a reconnect
      player.ore = 4;
      ore();                           // +1g, announced
      this.assertArrayEquals(lines, ['+1g Alpha Ore']);

      send(EVENTS.GRASS_CONNECTED);    // reconnected: 20 ore and 5 Alpha arrived while away
      player.ore = 24;
      ore();
      player.alpha = '15';
      alpha();
      this.assertArrayEquals(lines, ['+1g Alpha Ore']);

      player.ore = 26;                 // live again
      ore();
      this.assertArrayEquals(lines, ['+1g Alpha Ore', '+2g Alpha Ore']);
      feed.stop();

      // Stopped: no longer listening.
      player.ore = 30;
      ore();
      this.assertEquals(lines.length, 2);
    } finally {
      feed.stop();
      document.getElementById = getElementById;
    }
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
