import {DTest, DTestSuite} from "../framework/DTestFramework";
import {ObjectiveStateStore} from "../objectives/ObjectiveStateStore";
import {encode} from "../objectives/ObjectiveStateMerge";
import {GuildAPI} from "../api/GuildAPI";

const NOW_MS = 1764600000000;

class MemoryStorage {
  constructor() {
    this.items = new Map();
  }

  getItem(key) {
    return this.items.has(key) ? this.items.get(key) : null;
  }

  setItem(key, value) {
    this.items.set(key, String(value));
  }
}

class ManualTimers {
  constructor() {
    this.pending = new Map();
    this.nextId = 1;
  }

  setTimeout(callback, delay) {
    const id = this.nextId++;
    this.pending.set(id, {callback, delay});
    return id;
  }

  clearTimeout(id) {
    this.pending.delete(id);
  }

  delays() {
    return [...this.pending.values()].map(timer => timer.delay);
  }
}

class FakeTarget {
  constructor() {
    this.handlers = {};
  }

  addEventListener(type, handler) {
    (this.handlers[type] = this.handlers[type] || []).push(handler);
  }

  fire(type, event = {}) {
    (this.handlers[type] || []).forEach(handler => handler(event));
  }
}

/**
 * A store whose start() has been driven by hand, so each test runs synchronously:
 * the suite runner does not wait for promises.
 */
function loadedStore({storage = new MemoryStorage(), playerId = '1-101'} = {}) {
  const timers = new ManualTimers();
  const win = new FakeTarget();
  const doc = Object.assign(new FakeTarget(), {visibilityState: 'visible'});
  const store = new ObjectiveStateStore({
    guildAPI: {},
    storage,
    now: () => NOW_MS,
    timers,
    win,
    doc,
    fetchFn: null,
  });
  store.playerId = playerId;
  store.lifecycle = new AbortController();
  store.attachListeners();
  store.loaded = true;

  return {store, storage, timers, win};
}

/** Lets pending promise callbacks run (microtasks only). */
async function settle() {
  for (let turn = 0; turn < 20; turn++) {
    await Promise.resolve();
  }
}

export class ObjectiveStateStoreTest extends DTestSuite {

  constructor() {
    super('ObjectiveStateStoreTest');
  }

  applySavesLocallyAndSchedulesOnePushTest = new DTest('applySavesLocallyAndSchedulesOnePushTest', function() {
    const {store, storage, timers} = loadedStore();
    const seen = [];
    store.subscribe((state, source) => seen.push(source));

    this.assertEquals(store.apply({s: {intro: 1764599000000}}), true);
    this.assertEquals(store.apply({s: {'fact.mined': 1764599500000}}), true);

    const saved = JSON.parse(storage.getItem('objectiveState:1-101'));
    this.assertEquals(saved.state.s.intro, 1764599000000);
    this.assertEquals(saved.state.s['fact.mined'], 1764599500000);
    this.assertEquals(saved.dirty, true);
    // A burst of changes leaves a single pending push.
    this.assertArrayEquals(timers.delays(), [ObjectiveStateStore.PUSH_DELAY_MS]);
    this.assertArrayEquals(seen, ['local', 'local']);
  });

  applyingNothingNewChangesNothingTest = new DTest('applyingNothingNewChangesNothingTest', function() {
    const {store, timers} = loadedStore();
    store.apply({s: {intro: 1764599000000}});
    timers.pending.clear();

    this.assertEquals(store.apply({s: {intro: 1764599900000}}), false);
    this.assertEquals(timers.pending.size, 0);
  });

  serverCopyClearsDirtyOnlyWhenItHasEverythingTest = new DTest('serverCopyClearsDirtyOnlyWhenItHasEverythingTest', function() {
    const {store} = loadedStore();
    store.apply({s: {intro: 1764599000000}});

    store.mergeIn({v: 1, e: 0, o: {'alpha.deploy-extractor': {a: 1764598000000}}}, true);
    this.assertEquals(store.dirty, true);
    this.assertEquals(store.getState().o['alpha.deploy-extractor'].a, 1764598000000);

    store.mergeIn(JSON.parse(encode(store.getState())), true);
    this.assertEquals(store.dirty, false);
  });

  savedDirtyClearsOnceTheServerHasEverythingTest = new DTest('savedDirtyClearsOnceTheServerHasEverythingTest', function() {
    const {store, storage} = loadedStore();
    store.apply({s: {intro: 1764599000000}});
    this.assertEquals(JSON.parse(storage.getItem('objectiveState:1-101')).dirty, true);

    store.mergeIn(JSON.parse(encode(store.getState())), true);

    this.assertEquals(store.dirty, false);
    this.assertEquals(JSON.parse(storage.getItem('objectiveState:1-101')).dirty, false);
  });

  otherTabsUnsentChangesKeepTheSavedFlagTest = new DTest('otherTabsUnsentChangesKeepTheSavedFlagTest', function() {
    const storage = new MemoryStorage();
    const tabA = loadedStore({storage});
    const tabB = loadedStore({storage});
    tabA.store.apply({s: {intro: 1764599000000}});

    // B's server copy has only its own view; A's change in storage is still unsent.
    tabB.store.mergeIn({v: 1, e: 0}, true);

    this.assertEquals(tabB.store.dirty, true);
    this.assertEquals(tabB.store.getState().s.intro, 1764599000000);
    this.assertEquals(JSON.parse(storage.getItem('objectiveState:1-101')).dirty, true);
  });

  higherEpochFromServerReplacesLocalTest = new DTest('higherEpochFromServerReplacesLocalTest', function() {
    const {store, storage} = loadedStore();
    store.apply({s: {intro: 1764599000000}});

    store.mergeIn({v: 1, e: 1}, true);

    this.assertEquals(encode(store.getState()), '{"e":1,"v":1}');
    this.assertEquals(store.dirty, false);
    this.assertEquals(JSON.parse(storage.getItem('objectiveState:1-101')).state.e, 1);
  });

  otherTabsAreMergedNotOverwrittenTest = new DTest('otherTabsAreMergedNotOverwrittenTest', function() {
    const storage = new MemoryStorage();
    const tabA = loadedStore({storage});
    const tabB = loadedStore({storage});
    const seenByA = [];
    tabA.store.subscribe((state, source) => seenByA.push(source));

    tabA.store.apply({s: {intro: 1764599000000}});
    tabB.store.apply({j: {'howto.structs-basics': {r: 1764599100000}}});

    // B's write read A's first, so storage holds both.
    const saved = JSON.parse(storage.getItem('objectiveState:1-101')).state;
    this.assertEquals(saved.s.intro, 1764599000000);
    this.assertEquals(saved.j['howto.structs-basics'].r, 1764599100000);

    // A learns of B's change through the storage event.
    tabA.win.fire('storage', {key: 'objectiveState:1-101', newValue: storage.getItem('objectiveState:1-101')});
    this.assertEquals(tabA.store.getState().j['howto.structs-basics'].r, 1764599100000);
    this.assertArrayEquals(seenByA, ['local', 'remote']);
  });

  storageEventsForOtherPlayersAreIgnoredTest = new DTest('storageEventsForOtherPlayersAreIgnoredTest', function() {
    const {store, win} = loadedStore();
    win.fire('storage', {key: 'objectiveState:1-999', newValue: '{"state":{"v":1,"e":0,"s":{"intro":1764599000000}}}'});

    this.assertEquals(store.getState().s, undefined);
  });

  localCopyIsReadOnStartTest = new DTest('localCopyIsReadOnStartTest', function() {
    const storage = new MemoryStorage();
    storage.setItem('objectiveState:1-101', JSON.stringify({state: {v: 1, e: 0, s: {intro: 1764599000000}}, dirty: true}));
    const store = new ObjectiveStateStore({guildAPI: {}, storage, now: () => NOW_MS, timers: new ManualTimers(), win: null, doc: null});
    store.playerId = '1-101';

    const local = store.readLocal();
    this.assertEquals(local.state.s.intro, 1764599000000);
    this.assertEquals(local.dirty, true);
  });

  aSavedCopyCanBeReadBeforeStartTest = new DTest('aSavedCopyCanBeReadBeforeStartTest', function() {
    const storage = new MemoryStorage();
    storage.setItem('objectiveState:1-101', JSON.stringify({state: {v: 1, e: 0, s: {intro: 1764599000000}}, dirty: true}));
    const store = new ObjectiveStateStore({guildAPI: {}, storage, now: () => NOW_MS, timers: new ManualTimers(), win: null, doc: null});

    this.assertEquals(store.peekLocal('1-101').s.intro, 1764599000000);
    this.assertEquals(store.playerId, null);
    this.assertEquals(store.isLoaded(), false);
    this.assertEquals(encode(store.peekLocal('1-102')), '{"e":0,"v":1}');
    this.assertEquals(encode(store.peekLocal(null)), '{"e":0,"v":1}');
    storage.setItem('objectiveState:1-103', 'not json');
    this.assertEquals(encode(store.peekLocal('1-103')), '{"e":0,"v":1}');
  });

  unreadableLocalCopyFallsBackToEmptyTest = new DTest('unreadableLocalCopyFallsBackToEmptyTest', function() {
    const storage = new MemoryStorage();
    storage.setItem('objectiveState:1-101', 'not json');
    const store = new ObjectiveStateStore({guildAPI: {}, storage, now: () => NOW_MS, timers: new ManualTimers(), win: null, doc: null});
    store.playerId = '1-101';

    this.assertEquals(encode(store.readLocal().state), '{"e":0,"v":1}');
  });

  retryDelaysBackOffAndStayAtTheLastTest = new DTest('retryDelaysBackOffAndStayAtTheLastTest', function() {
    const {store} = loadedStore();
    this.assertArrayEquals(
      [0, 1, 2, 3, 4, 10].map(attempt => store.retryDelay(attempt)),
      [5000, 15000, 60000, 300000, 300000, 300000]
    );
  });
  aPullForAnEndedSessionIsNeverMergedTest = new DTest('aPullForAnEndedSessionIsNeverMergedTest', async function() {
    const storage = new MemoryStorage();
    const answers = [];
    const requests = [];
    const store = new ObjectiveStateStore({
      guildAPI: {getObjectiveState: (playerId, options) => {
        requests.push({playerId, ...options});
        return new Promise(resolve => answers.push(resolve));
      }},
      storage,
      now: () => NOW_MS,
      timers: new ManualTimers(),
      win: new FakeTarget(),
      doc: Object.assign(new FakeTarget(), {visibilityState: 'visible'}),
      fetchFn: null,
    });

    // Player 1-101's pull is still out when 1-202 signs in.
    store.start('1-101');
    store.start('1-202');
    this.assertEquals(requests[0].signal.aborted, true);
    this.assertArrayEquals(requests.map(request => request.playerId), ['1-101', '1-202']);

    answers[0]({state: {v: 1, e: 0, s: {intro: 1764599000000}}});
    answers[1]({state: {v: 1, e: 0, s: {'fact.mined': 1764599500000}}});
    await settle();

    this.assertEquals(store.playerId, '1-202');
    this.assertEquals(store.isLoaded(), true);
    this.assertEquals(store.getState().s.intro, undefined);
    this.assertEquals(store.getState().s['fact.mined'], 1764599500000);
    this.assertEquals(JSON.parse(storage.getItem('objectiveState:1-202')).state.s.intro, undefined);
  });

  playersBehindOneUrlCacheNeverShareAReviewTest = new DTest('playersBehindOneUrlCacheNeverShareAReviewTest', async function() {
    // A host's proxy that answers any GET it has seen before, whoever is asking.
    const cache = new Map();
    const saved = {
      '1-101': {v: 1, e: 0, s: {arrival: 1764599000000, intro: 1764599000000}},
      '1-202': {v: 1, e: 0},
    };
    const facts = {'1-101': {mined: 1764599500000}, '1-202': {mined: null}};
    const start = async signedIn => {
      const guildAPI = new GuildAPI();
      guildAPI.ajax = {get: async url => {
        if (!cache.has(url)) {
          const data = url.includes('/objective-facts') ? facts[signedIn] : {state: saved[signedIn], revision: 1};
          cache.set(url, {success: true, errors: [], data});
        }
        return cache.get(url);
      }};
      const store = new ObjectiveStateStore({
        guildAPI,
        storage: new MemoryStorage(),
        now: () => NOW_MS,
        timers: new ManualTimers(),
        win: null,
        doc: null,
      });
      await store.start(signedIn);
      return {store, history: await guildAPI.getObjectiveFacts(signedIn)};
    };

    const first = await start('1-101');
    const second = await start('1-202');

    this.assertEquals(first.store.getState().s.arrival, 1764599000000);
    this.assertEquals(first.history.mined, 1764599500000);
    this.assertEquals(encode(second.store.getState()), '{"e":0,"v":1}');
    this.assertEquals(second.history.mined, null);
  });

  everyWriteNamesThePlayerItBelongsToTest = new DTest('everyWriteNamesThePlayerItBelongsToTest', async function() {
    const {store} = loadedStore();
    const urls = [];
    store.guildAPI = new GuildAPI();
    store.guildAPI.ajax = {put: async url => {
      urls.push(url);
      return {success: true, errors: [], data: {state: {v: 1, e: 0}, revision: 1}};
    }};
    store.fetchFn = async url => urls.push(url);
    store.apply({s: {intro: 1764599000000}});

    await store.push();
    store.flushOnExit();

    this.assertArrayEquals(urls.map(url => url.split('/player/')[1]), [
      'objective-state?player_id=1-101',
      'objective-state?player_id=1-101',
    ]);
  });
}
