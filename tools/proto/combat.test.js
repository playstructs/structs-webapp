import assert from 'node:assert/strict';
import captured from './combat-v022.json';
import attackRuns from './combat-attack-run.json';

globalThis.window = new EventTarget();
globalThis.CustomEvent = class extends Event { constructor(name) { super(name); } };
const {StructListener} = require('../../src/js/grass_listeners/StructListener');
const {ANIMATION} = require('../../src/js/constants/AnimationConstants');

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

// The real listener and animation factory, as [struct id, first animation name] in play order.
function playOrder(detail) {
  const events = [];
  const gameState = {keyPlayers: {player: {planetMapType: 'home'}}, home: {mapId: 'home-map'},
    actionBarLock: {getCurrentAction: () => null}, animationEventQueue: {enqueue: event => events.push(event)}};
  const listener = new StructListener(gameState, {}, {refreshStruct: async () => null});
  listener.handleStructAttack('fixture', {category: 'struct_attack', subject: 'fixture', detail: freeze(detail)});
  return events.map(event => [event.structId, event.animationNames[0]]);
}

function testAttackRuns() {
  const {ATTACK, IMPACT} = ANIMATION.NAMES;
  assert.equal(attackRuns.fixtures.length, 2);
  for (const {name, detail} of attackRuns.fixtures) {
    assert.equal(detail.eventAttackShotDetail.length, 3);
    const attacker = detail.attackerStructId;
    const volley = detail.eventAttackShotDetail.at(-1);
    const defender = volley.eventAttackDefenderCounterDetail[0].counterByStructId;
    const order = playOrder(detail);
    const damaged = volley.blocked ? volley.blockedByStructId : volley.targetStructId;
    assert.deepEqual([order[0], order[1][0], ...order.slice(2, 5)], [
      [defender, ATTACK.PRIMARY_WEAPON],
      attacker,
      [attacker, ATTACK.SECONDARY_WEAPON],
      [damaged, IMPACT.HORIZONTAL.GATLING],
      [volley.targetStructId, ATTACK.SECONDARY_WEAPON],
    ], `${name}: defender counters, then one attack, then its damage and the target counter`);
    assert.equal(order.length, 6, `${name}: nothing repeats per projectile`);
  }

  // Separate volleys each keep their own attack, even against the same target.
  for (const [name, attacks] of [['multiple_projectiles_overkill', 1], ['multiple_targets_and_projectiles', 2],
    ['distinct_targets_preserve_their_own_health', 2], ['repeated_target_starts_from_previous_volley', 2],
    ['multi_projectile_blocker_leaves_target_untouched', 1]]) {
    const fixture = captured.fixtures.find(fixture => fixture.name.endsWith(`/${name}`));
    const detail = JSON.parse(fixture.event.attributes.find(row => row.key === 'eventAttackDetail').value);
    const listener = new StructListener({}, {}, {});
    assert.equal(listener.getVolleyResults(detail.eventAttackShotDetail).length, attacks, name);
  }
}

async function main() {
  testAttackRuns();
  assert.equal(captured.release, '0cc3a0b9ec0974dcfd668ab862f9ab562ec0575d');
  assert.equal(captured.fixtures.length, 14);
  for (const fixture of captured.fixtures) {
    const detail = freeze(JSON.parse(fixture.event.attributes.find(row => row.key === 'eventAttackDetail').value));
    const events = [], refreshes = new Set();
    const canonical = freeze({attackerHealth: detail.attackerHealthAfter,
      targetHealth: detail.eventAttackShotDetail.at(-1).targetHealthAfter});
    const gameState = {keyPlayers: {player: {planetMapType: 'home'}}, home: {mapId: 'home-map'}, canonical,
      actionBarLock: {getCurrentAction: () => null}, animationEventQueue: {enqueue: event => events.push(event)}};
    const manager = {refreshStruct: async id => {refreshes.add(id);}, getStructById: () => canonical};
    const listener = new StructListener(gameState, {}, manager);
    listener.animationEventFactory = {
      makeAttackAnimationEvent: (...args) => ({kind: 'attack', id: args[0], health: args[3], options: {}}),
      makeReceiveDamageAnimationEvent: (...args) => ({kind: 'receive', id: args[0], before: Number(args[7]), after: Number(args[8]), evaded: args[9], options: {}}),
      makeDestroyAnimationEvent: (...args) => ({kind: 'destroy', id: args[0], options: {}}),
    };
    listener.handleStructAttack('fixture', {category: 'struct_attack', subject: 'fixture', detail});
    await Promise.resolve();
    for (const shot of detail.eventAttackShotDetail) {
      if (!shot.targetCountered) continue;
      const counterIndex = events.findIndex(event => event.kind === 'attack' && event.id === shot.targetStructId
        && event.options.badge === ANIMATION.BADGES.COUNTER_ATTACK);
      assert.ok(counterIndex >= 0, `${fixture.name}: a reported counter must play even if the target later dies`);
      const counterHealth = Number(shot.targetHealthBefore) - (shot.blocked || shot.evaded || shot.evadedByPlanetaryDefenses ? 0 : Number(shot.damage));
      assert.equal(Number(events[counterIndex].health), counterHealth, `${fixture.name}: counter uses pre-rebound health`);
      if (shot.targetDestroyed) {
        const destruction = events.findIndex(event => event.kind === 'destroy' && event.id === shot.targetStructId);
        assert.ok(destruction > counterIndex, `${fixture.name}: destruction follows the target counter`);
        const rebound = events.findIndex((event, index) => index > counterIndex && event.kind === 'receive'
          && event.id === shot.targetStructId && event.after === Number(shot.targetHealthAfter));
        assert.ok(rebound > counterIndex && rebound < destruction, `${fixture.name}: final damage follows the counter`);
        assert.equal(events[rebound].before, counterHealth);
      }
    }
    for (const event of events.filter(event => event.kind === 'receive' && event.evaded)) {
      assert.equal(event.after, event.before, `${fixture.name}: evasion must not apply later rebound damage`);
    }
    const destroyed = events.filter(event => event.kind === 'destroy').map(event => event.id);
    assert.equal(new Set(destroyed).size, destroyed.length, `${fixture.name}: destruction is enqueued once`);
    if (detail.attackerHealthAfter === '0') assert.ok(destroyed.includes(detail.attackerStructId));
    for (const shot of detail.eventAttackShotDetail) {
      assert.ok(refreshes.has(shot.targetStructId), `${fixture.name}: refresh the target even when it evades`);
      for (const counter of shot.eventAttackDefenderCounterDetail) assert.ok(refreshes.has(counter.counterByStructId));
      if (shot.targetDestroyed) assert.ok(destroyed.includes(shot.targetStructId));
      if (shot.blockerDestroyed) assert.ok(destroyed.includes(shot.blockedByStructId));
    }
    assert.equal(gameState.canonical, canonical, 'Animation replay cannot replace indexed state');
    assert.ok(refreshes.has(detail.attackerStructId));
  }
  console.log('Combat: 14 captured release scenarios preserve counters, evasion, observed health, rebound ordering and one destruction per struct; 2 live Attack Runs play counters before a single attack.');
}
main().then(()=>{process.exitCode=0;},error=>{console.error(error);process.exitCode=1;});
