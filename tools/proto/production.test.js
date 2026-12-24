import assert from 'node:assert/strict';
import {ProductionManager} from '../../src/js/managers/ProductionManager';
import {ProductionOffcanvas} from '../../src/js/view_models/components/offcanvas/ProductionOffcanvas';
import {Production} from '../../src/js/models/Production';
import {EVENTS} from '../../src/js/constants/Events';

const HOUR = 3600;
/** The chain's time. This device's is a day ahead of it, which must not matter. */
const NOW = Math.floor(Date.now() / 1000) - 24 * HOUR;
const settle = () => new Promise(resolve => setImmediate(resolve));

function production(values = {}) {
  return Object.assign(new Production(), {
    struct_id: '5-1', player_id: '1-1', planet_id: '2-1', category: 'MINE', required: 3,
    deadline: String(NOW + 13 * HOUR), ...values,
  });
}

/** Replies are released by hand, so each test decides when and in what order they land. */
function managerFixture() {
  globalThis.window = new EventTarget();
  const reads = [], changes = [];
  const gameState = {currentBlockHeight: 100, currentBlockTime: NOW * 1000, production: [], keyPlayers: {player: {id: '1-1'}}, isSessionCurrent: () => true};
  const refreshed = [];
  const structManager = {
    getStructById: id => Object.values(gameState.keyPlayers).map(player => player.structs?.[id]).find(Boolean) ?? null,
    isOreRig: struct => struct.isRig,
    refreshStruct: async (id, mapType) => { refreshed.push(`${id}@${mapType}`); },
    refreshOthersOreRigs: () => { refreshed.push('others'); },
  };
  const api = {getPlayer: async () => ({structs_load: 25}), getProductionByPlayerId: playerId => new Promise((resolve, reject) => reads.push({playerId, reject,
    reply: (height, rows = [production()]) => resolve(Object.assign(rows, {snapshot_meta: {height: String(height)}}))}))};
  window.addEventListener(EVENTS.PRODUCTION_CHANGED, () => changes.push(gameState.production));
  const block = height => {
    gameState.currentBlockHeight = height;
    window.dispatchEvent(new Event(EVENTS.BLOCK_HEIGHT_CHANGED));
  };
  return {gameState, reads, changes, refreshed, block, manager: new ProductionManager(gameState, api, structManager)};
}

/** Lapsed rigs stay in the player's stored power use, and no message says so. */
async function loadTests() {
  const f = managerFixture();
  const player = {id: '1-1', player: {structs_load: 1025}, setStructsLoad(load) { this.player.structs_load = load; }};
  f.gameState.keyPlayers = {player};
  const asked = [];
  f.manager.guildAPI.getPlayer = () => new Promise((resolve, reject) => asked.push({resolve, reject}));
  f.manager.start();
  f.reads[0].reply(100);
  await settle();
  assert.equal(asked.length, 0);

  f.gameState.currentBlockHeight = 101;
  window.dispatchEvent(new Event(EVENTS.DAILY_RESET));
  assert.equal(asked.length, 0, 'the indexer has to reach the new day first');
  f.reads[1].reply(101);
  await settle();
  assert.equal(asked.length, 1);
  f.block(102);
  assert.equal(asked.length, 1, 'one at a time');
  asked[0].reject(new Error('offline'));
  await settle();
  f.block(103);
  assert.equal(asked.length, 2, 'a failed read is tried again on the next block');
  asked[1].resolve({structs_load: 25});
  await settle();
  assert.equal(player.player.structs_load, 25);
  f.block(104);
  assert.equal(asked.length, 2);
  assert.equal(f.reads.length, 2);

  // Turning a rig on settles the rest, so its message is right and newer than the reply.
  window.dispatchEvent(new Event(EVENTS.DAILY_RESET));
  f.reads[2].reply(104);
  await settle();
  player.setStructsLoad(525);
  asked[2].resolve({structs_load: 25});
  await settle();
  assert.equal(player.player.structs_load, 525);
  f.block(105);
  assert.equal(asked.length, 3);
}

/** A finished build is not reported to the server's daily steps by anything else. */
async function builtTests() {
  const f = managerFixture();
  f.manager.start();
  f.reads[0].reply(100, [production({activation_blocker: 'building'})]);
  await settle();
  const built = (id, owner, isRig) => window.dispatchEvent(Object.assign(new Event(EVENTS.STRUCT_BUILT), {struct: {id, owner, isRig}}));
  built('5-8', '1-1', false);
  built('5-9', '1-2', true);
  assert.equal(f.reads.length, 1);

  built('5-1', '1-1', true);
  assert.equal(f.reads.length, 2, 'at once, not on the routine read a minute later');
  f.reads[1].reply(100, [production({activation_blocker: 'building'})]);
  await settle();
  f.block(101);
  assert.equal(f.reads.length, 3, 'the build may be in a block this page has yet to hear of');
  f.reads[2].reply(101);
  await settle();
  assert.equal(f.gameState.production[0].activation_blocker, '');
  f.block(102);
  assert.equal(f.reads.length, 3);
}

async function managerTests() {
  const f = managerFixture();
  f.manager.start();
  assert.equal(f.reads.length, 1);
  assert.equal(f.reads[0].playerId, '1-1');

  // An indexer still behind the block that prompted the read is asked again.
  f.reads[0].reply(99);
  await settle();
  assert.equal(f.changes.length, 1);
  f.block(101);
  assert.equal(f.reads.length, 2);
  f.reads[1].reply(101);
  await settle();
  f.block(102);
  assert.equal(f.reads.length, 2, 'up to date, so nothing to ask');

  // A finished step is read at once, and an older reply never replaces a newer one.
  window.dispatchEvent(new Event(EVENTS.TASK_CMD_RECONCILE));
  assert.equal(f.reads.length, 3);
  const latest = f.gameState.production;
  f.reads[2].reply(100, [production({progress: 2})]);
  await settle();
  assert.equal(f.gameState.production, latest);

  // A failed read is retried on the next block.
  f.block(103);
  f.reads[3].reject(new Error('offline'));
  await settle();
  f.block(104);
  assert.equal(f.reads.length, 5);
  f.reads[4].reply(104, [production({deadline: String(NOW - 1)})]);
  await settle();
  f.block(105);
  assert.equal(f.reads.length, 6, 'the Daily Reset has passed');

  // A reply that lands after logout belongs to nobody.
  f.manager.stop();
  const seen = f.changes.length;
  f.reads[5].reply(105);
  await settle();
  assert.deepEqual(f.gameState.production, []);
  assert.equal(f.changes.length, seen);
  f.block(200);
  assert.equal(f.reads.length, 6);

  // Nor does one asked for by a player who has since been switched.
  const g = managerFixture();
  g.manager.start();
  g.gameState.keyPlayers.player.id = '1-2';
  g.reads[0].reply(100);
  await settle();
  assert.deepEqual(g.gameState.production, []);

  // Midnight switches rigs off without telling anyone.
  const h = managerFixture();
  const rig = (id, online = true, isRig = true) => ({id, isRig, isOnline: () => online});
  const loads = [];
  h.gameState.keyPlayers = {
    player: {id: '1-1', planetMapType: 'alphaBase', structs: {'5-1': rig('5-1')}, setStructsLoad: load => loads.push(load)},
  };
  h.manager.start();
  h.reads[0].reply(100, [production({online: true, activation_blocker: 'active'})]);
  await settle();
  assert.deepEqual(h.refreshed, []);
  // A read from before the height asked for says nothing about the player's own rig.
  h.gameState.currentBlockHeight = 102;
  h.manager.request();
  h.reads[1].reply(101);
  await settle();
  assert.deepEqual(h.refreshed, [], 'it may only just have been activated');
  h.block(103);
  h.reads[2].reply(103);
  await settle();
  assert.deepEqual(h.refreshed, ['5-1@alphaBase']);
  assert.deepEqual(loads, [25]);
  h.refreshed.length = 0;
  // The other players' rigs go by the day of the latest block, for as long as the session lasts.
  window.dispatchEvent(new Event(EVENTS.DAILY_RESET));
  assert.deepEqual(h.refreshed, ['others']);
  h.reads[3].reply(103);
  await settle();
  assert.deepEqual(loads, [25, 25]);
  h.refreshed.length = 0;
  h.manager.stop();
  window.dispatchEvent(new Event(EVENTS.DAILY_RESET));
  assert.deepEqual(h.refreshed, []);

  for (const change of [{persistenceEnabled: false}, {keyPlayers: {player: {id: null}}}]) {
    const watching = managerFixture();
    Object.assign(watching.gameState, change);
    watching.manager.start();
    assert.equal(watching.reads.length, 0);
  }
}

function menu(rows, {category = 'MINE', online = false, task = null, canActivate = true, isActivating = false} = {}) {
  const tasks = {
    getProcessByStructIdAndType: () => task ? {state: task} : null,
    getProcessPercentCompleteEstimate: () => 0.25,
    getProcessTimeRemainingEstimate: () => 15 * 60000,
  };
  const rig = {getStruct: () => ({isOnline: () => online, isDestroyed: () => false}),
    canActivate: () => canActivate, isActivating: () => isActivating, activate: () => {}};
  return new ProductionOffcanvas({production: rows, getChainTime: () => NOW * 1000}, tasks, '5-1', category, rig);
}

const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const count = (html, part) => html.split(part).length - 1;
const task = values => ({iterations: 0, isCompleted: () => false, isSubmissionHeld: () => false, getPID: () => '5-1', ...values});

function screenTests() {
  const start = menu([production()]).renderHTML();
  assert.match(text(start), /^1\. Locate Ore Start Scan Time remaining: 13h.* 2\. Mining Laser 3\. Extract Ore$/);
  assert.match(start, /Step must be completed before Daily Reset \(\d+(AM|PM) ET\)\./);
  assert.doesNotMatch(start, /<button[^>]*disabled/);
  assert.match(menu([production()], {canActivate: false}).renderHTML(), /<button[^>]*disabled/);

  // Nothing to press while the progress, the activation or the first hash is awaited.
  for (const waiting of [menu([]), menu([production()], {isActivating: true}), menu([production({activation_blocker: 'active'})]),
    menu([production({activation_blocker: 'building'})]),
    menu([production()], {online: true}), menu([production()], {online: true, task: task()})]) {
    const html = waiting.renderHTML();
    assert.equal(count(html, 'production-loading'), 1);
    assert.doesNotMatch(html, /<button/);
  }

  const working = menu([production({progress: 1, online: true})], {online: true, task: task({iterations: 5})});
  assert.match(text(working.renderHTML()), /^1\. Locate Ore Ore Located 2\. Mining Laser Cutting\.\.\. 15m 3\. Extract Ore$/);
  assert.match(working.renderHTML(), /width: 25%/);
  // The bar stays full, rather than starting over, while the proof settles.
  working.taskManager.getProcessByStructIdAndType = () => null;
  assert.match(working.renderHTML(), /width: 100%/);

  const held = task({iterations: 5, isCompleted: () => true, isSubmissionHeld: () => true});
  assert.match(text(menu([production({submission_blocker: 'under_raid'})], {online: true, task: held}).renderHTML()), /On hold: under raid/);
  assert.match(text(menu([production({submission_blocker: 'no_ore'})], {online: true, task: held}).renderHTML()), /On hold: no Ore/);

  const cooldown = menu([production({progress: 1, solved_today: true, activation_blocker: 'solved_today'})]).renderHTML();
  assert.match(text(cooldown), /^1\. Locate Ore Ore Located 2\. Mining Laser Equipment on Cooldown Time remaining: 13h.* 3\. Extract Ore$/);
  assert.match(cooldown, /Struct will become available after Daily Reset/);

  // The step that pays out leaves every step ticked until the Daily Reset.
  const finished = menu([production({category: 'REFINE', required: 6, solved_today: true, run_complete: true})], {category: 'REFINE'}).renderHTML();
  assert.equal(count(finished, 'icon-success'), 6);
  assert.match(text(finished), /^Equipment on Cooldown/);

  // A replacement for a rig worked on today has made no steps of its own.
  const replaced = menu([production({category: 'REFINE', required: 6, solved_today: true, activation_blocker: 'solved_today'})], {category: 'REFINE'}).renderHTML();
  assert.equal(count(replaced, 'icon-success'), 0);

  const reset = menu([production({progress_reset: true})]).renderHTML();
  assert.match(text(reset), /^The Extractor was idle for too long\. Progress was reset\. 1\. Locate Ore Start Scan 2\./);
  assert.doesNotMatch(menu([production({progress_reset: true})], {online: true}).renderHTML(), /idle for too long/);

  const empty = menu([production({activation_blocker: 'no_ore'})]).renderHTML();
  assert.match(text(empty), /No Ore left on this planet/);
  assert.doesNotMatch(empty, /<button/);
}

managerTests().then(loadTests).then(builtTests).then(() => {
  screenTests();
  console.log('Production menus and their reads passed.');
  process.exitCode = 0;
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
