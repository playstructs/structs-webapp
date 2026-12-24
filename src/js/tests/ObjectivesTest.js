import {DTest, DTestSuite} from "../framework/DTestFramework";
import {OBJECTIVES, OBJECTIVES_BY_ID, ARRIVAL, INTRO, OBJECTIVES_MENU_HINT, JOURNAL_INTRO} from "../objectives/definitions/index";
import {POINT_AT} from "../objectives/definitions/builders";
import {StructAttackResolvedEvent} from "../events/StructAttackResolvedEvent";
import {conditionKinds, STRUCT_PREDICATES, CONTEXT_SOURCES} from "../objectives/conditions";
import {SPEAKER_PRESENTATION} from "../objectives/speakers";
import {ObjectiveEngine} from "../objectives/ObjectiveEngine";
import {ACQUISITION_SPACING_MS, DialogueDirector, LOCK_RETRY_MS} from "../objectives/DialogueDirector";
import {EVENTS} from "../constants/Events";
import {FeatureGates} from "../objectives/FeatureGates";
import {emptyDocument, merge, sanitize} from "../objectives/ObjectiveStateMerge";
import {ObjectivesOffcanvas} from "../view_models/components/offcanvas/ObjectivesOffcanvas";
import {JournalObjectivesViewModel} from "../view_models/journal/JournalObjectivesViewModel";
import {BriefingTemplate} from "../view_models/templates/BriefingTemplate";
import {ObjectiveServices} from "../objectives/ObjectiveServices";
import {JOURNAL_ENTRIES, JOURNAL_UNLOCK} from "../journal/JournalManifest";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {hasCopy, PENDING_COPY, t} from "../i18n/Copy";
import {MapDialogueInterrupted} from "../framework/MapDialogue";
import {SUIOffcanvas} from "../sui/SUIOffcanvas";
import {Production} from "../models/Production";
import {PRODUCTION_MENUS} from "../constants/ProductionConstants";

const NOW = 1764600000000;

/** Struct types the tests need, by id and name. */
const TYPES = [
  {id: 1, type: 'Command Ship', category: 'fleet', is_command: true},
  {id: 9, type: 'Tank', category: 'fleet', primary_weapon_control: 'unguided'},
  {id: 5, type: 'Cruiser', category: 'fleet', primary_weapon_control: 'guided', hasSignalJamming: () => true},
  {id: 14, type: 'Ore Extractor', category: 'planet'},
  {id: 15, type: 'Ore Refinery', category: 'planet'},
  {id: 19, type: 'Planetary Defense Cannon', category: 'planet', hasPlanetaryDefenses: () => true},
  {id: 20, type: 'Field Generator', category: 'planet'},
];

function makeStruct(id, typeName, extra = {}) {
  const type = TYPES.find(candidate => candidate.type === typeName);
  return {
    id, type: type.id, owner: '1-101', operating_ambit: 'land', protected_struct_id: null,
    isBuilt: () => true, isDestroyed: () => false, ...extra,
  };
}

function makeProduction(category, extra = {}) {
  return Object.assign(new Production(), {
    category, struct_id: '5-2', required: category === 'MINE' ? 3 : 6, deadline: String(NOW / 1000), ...extra,
  });
}

function makeWorld() {
  const structs = {'5-1': makeStruct('5-1', 'Command Ship', {operating_ambit: 'space'})};
  const keyPlayer = {
    id: '1-101',
    player: {planet_id: '2-1'},
    planet: {id: '2-1', undiscovered_ore: 5, name: 'Hoag'},
    fleet: {command_struct: '5-1'},
    structs,
    isCommandStructAlive() {
      const ship = this.structs[this.fleet.command_struct];
      return !!ship && ship.isBuilt() && !ship.isDestroyed();
    },
  };
  const gameState = {
    keyPlayers: {[PLAYER_TYPES.PLAYER]: keyPlayer},
    production: [],
    currentBlockTime: NOW,
    structTypes: {
      getStructTypeById: id => TYPES.find(type => type.id === id),
      getStructType: name => TYPES.find(type => type.type === name),
    },
  };
  return {gameState, keyPlayer};
}

/** An in-memory store with the real merge. */
function makeStore(initial = emptyDocument()) {
  return {
    state: initial,
    getState() {
      return this.state;
    },
    isLoaded: () => true,
    apply(partial) {
      this.state = merge(this.state, sanitize({...emptyDocument(), ...partial, e: this.state.e}, NOW));
      return true;
    },
    subscribe: () => () => {},
  };
}

function makeEngine(store, gameState) {
  const unlocked = [];
  const ticks = [];
  const sequences = [];
  const engine = new ObjectiveEngine({
    gameState,
    store,
    guildAPI: {getObjectiveFacts: () => new Promise(() => {})},
    director: {
      refresh() {},
      enqueueSequence: (id, steps, onEnd) => sequences.push({id, steps, onEnd}),
    },
    unlockJournalEntry: (entry, announce) => {
      unlocked.push([entry, announce]);
      store.apply({j: {[entry]: {u: NOW}}});
      return true;
    },
    tick: line => ticks.push(line.text),
    now: () => NOW,
    defer: callback => callback(),
  });
  engine.ready = true;
  return {engine, unlocked, ticks, sequences};
}

const has = (state, id, field) => !!state.o?.[id]?.[field];

/** A window event as the game sends it. */
function gameEvent(type, extra = {}) {
  return Object.assign(new CustomEvent(type), extra);
}

/**
 * Lets pending promise callbacks run. Microtasks only: a real timer would also
 * let other suites' leftover timers fire before the runner finishes.
 */
async function settle() {
  for (let turn = 0; turn < 20; turn++) {
    await Promise.resolve();
  }
}

/** Timers that only fire when the test says so. */
function manualTimers() {
  return {
    pending: [],
    setTimeout(callback, delay) {
      this.pending.push({callback, delay});
      return this.pending.length;
    },
    clearTimeout() {},
  };
}

/** A MapDialogue stand-in that records each line and resolves at once. */
function recordingDialogue(shown, show = () => Promise.resolve()) {
  return {
    show: (html) => {
      shown.push(html);
      return show(html);
    },
    hide() {},
  };
}

export class ObjectivesTest extends DTestSuite {

  constructor() {
    super('ObjectivesTest');
  }

  definitionsAreCompleteTest = new DTest('definitionsAreCompleteTest', function() {
    const ids = new Set();
    const kinds = conditionKinds();
    const screens = ['planet-scan', 'planetary-beacon', ...Object.keys(BriefingTemplate.ALPHA_BASE_STEPS)];
    const checkStep = (step) => {
      this.assertEquals(hasCopy(step.textKey), true);
      this.assertEquals(t(step.textKey) !== '' || PENDING_COPY.includes(step.textKey), true);
      this.assertEquals(!!SPEAKER_PRESENTATION[step.speaker], true);
      this.assertEquals(step.screen === null || screens.includes(step.screen), true);
    };

    for (const definition of OBJECTIVES) {
      this.assertEquals(ids.has(definition.id), false);
      ids.add(definition.id);
      this.assertEquals(/^[a-z0-9][a-z0-9.-]{0,95}$/.test(definition.id), true);
      for (const key of [definition.titleKey, definition.descriptionKey, definition.cheatsheetKey]) {
        this.assertEquals(hasCopy(key) && t(key) !== '', true);
      }
      for (const requirement of [...definition.prerequisites, definition.completion]) {
        this.assertEquals(kinds.includes(requirement.kind), true);
        if (requirement.id) {
          this.assertEquals(OBJECTIVES_BY_ID.has(requirement.id), true);
        }
        if (requirement.predicate) {
          this.assertEquals(typeof STRUCT_PREDICATES[requirement.predicate], 'function');
        }
      }
      for (const source of Object.values(definition.context ?? {})) {
        this.assertEquals(typeof CONTEXT_SOURCES[source], 'function');
      }
      [...definition.acquisitionDialogue, ...definition.completionDialogue].forEach(checkStep);
      for (const reward of [...definition.acquisitionRewards, ...definition.completionRewards]) {
        this.assertEquals(reward.kind === 'feature' || JOURNAL_ENTRIES.has(reward.entry), true);
      }
    }
    [...ARRIVAL, ...INTRO, OBJECTIVES_MENU_HINT, ...JOURNAL_INTRO].forEach(checkStep);
    this.assertEquals(OBJECTIVES.length, 23);
  });

  everyLockedJournalEntryCanBeUnlockedTest = new DTest('everyLockedJournalEntryCanBeUnlockedTest', function() {
    const rewarded = new Set(OBJECTIVES.flatMap(definition => [...definition.acquisitionRewards, ...definition.completionRewards])
      .filter(reward => reward.kind === 'journal').map(reward => reward.entry));
    for (const entry of JOURNAL_ENTRIES.values()) {
      if (entry.unlock === JOURNAL_UNLOCK.LOCKED) {
        this.assertEquals(rewarded.has(entry.id) || (!!entry.structType && entry.unlockOnBuild !== false), true);
      }
    }
  });

  newPlayerFirstObjectiveFlowTest = new DTest('newPlayerFirstObjectiveFlowTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore();
    const {engine, unlocked, ticks} = makeEngine(store, gameState);

    // Nothing before the intro has been read.
    engine.evaluate();
    this.assertEquals(has(store.state, 'alpha.deploy-extractor', 'a'), false);

    store.apply({s: {intro: NOW, 'trigger.intro': NOW}});
    engine.evaluate();
    this.assertEquals(has(store.state, 'alpha.deploy-extractor', 'a'), true);
    this.assertArrayEquals(unlocked.map(([entry]) => entry), ['howto.battlegrounds', 'howto.planetary-structs']);
    this.assertEquals(ticks.at(-1), 'Objectives Updated');

    keyPlayer.structs['5-2'] = makeStruct('5-2', 'Ore Extractor');
    engine.evaluate();
    this.assertEquals(has(store.state, 'alpha.deploy-extractor', 'c'), true);
    this.assertEquals(has(store.state, 'alpha.locate-ore', 'a'), true);
    // The Tank needs Locate Ore to have been given, which happens in the same pass.
    this.assertEquals(has(store.state, 'combat.deploy-tank', 'a'), true);
    this.assertEquals(unlocked.some(([entry, announce]) => entry === 'codex.ls-0-laser-sword-ore-extractor' && announce), true);
  });

  historyCountsWhateverDidTheWorkTest = new DTest('historyCountsWhateverDidTheWorkTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    keyPlayer.structs['5-2'] = makeStruct('5-2', 'Ore Extractor');
    keyPlayer.structs['5-3'] = makeStruct('5-3', 'Ore Refinery');
    const store = makeStore();
    const {engine} = makeEngine(store, gameState);
    store.apply({s: {'trigger.intro': NOW}});

    // Mined (by an agent, another device…) before the objective was even given.
    engine.recordFact('mined', NOW - 1000);
    engine.evaluate();

    this.assertEquals(has(store.state, 'alpha.extract-ore', 'c'), true);
    // A Refinery already standing completes Deploy a Refinery straight away (plan D2).
    this.assertEquals(has(store.state, 'alpha.deploy-refinery', 'c'), true);
    this.assertEquals(has(store.state, 'alpha.prep-clean-room', 'a'), true);
    this.assertEquals(has(store.state, 'alpha.prep-clean-room', 'c'), false);

    engine.recordFacts({refined: NOW, reactor_infused: NOW, seized: null, mined: NOW});
    this.assertEquals(has(store.state, 'alpha.infuse-reactor', 'c'), true);
    this.assertEquals(store.state.f['deploy.field-generator'] > 0, true);
  });

  dailyStepsAreGivenAsTheirCooldownEndsTest = new DTest('dailyStepsAreGivenAsTheirCooldownEndsTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    keyPlayer.structs['5-2'] = makeStruct('5-2', 'Ore Extractor');
    const store = makeStore({v: 1, e: 0, s: {'trigger.intro': NOW}});
    const {engine, unlocked} = makeEngine(store, gameState);
    const show = (category, extra) => {
      gameState.production = [makeProduction(category, extra)];
      engine.recordProduction();
      engine.evaluate();
    };
    const given = id => has(store.state, id, 'a');
    const done = id => has(store.state, id, 'c');

    // The objectives cover the chain's steps in the menus' order.
    const chains = {
      MINE: ['alpha.locate-ore', 'alpha.mining-laser', 'alpha.extract-ore'],
      REFINE: ['alpha.prep-clean-room', 'alpha.protection-grid', 'alpha.load-ore', 'alpha.mix-chemical-bath', 'alpha.purify-ore', 'alpha.refine-ore'],
    };
    for (const [category, ids] of Object.entries(chains)) {
      const required = ids.length;
      this.assertEquals(PRODUCTION_MENUS[category].steps.length, required);
      if (category === 'REFINE') {
        keyPlayer.structs['5-3'] = makeStruct('5-3', 'Ore Refinery');
      }
      show(category, {online: true});
      ids.forEach((id, index) => {
        const step = index + 1;
        this.assertEquals(given(id), true);
        this.assertEquals(done(id), false);
        // Solved for today: the next one waits for the Daily Reset.
        show(category, {solved_today: true, progress: step === required ? 0 : step});
        if (step === required) {
          engine.recordFact(category === 'MINE' ? 'mined' : 'refined', NOW);
        }
        this.assertEquals(done(id), true);
        if (step < required) {
          this.assertEquals(given(ids[step]), false);
          show(category, {progress: step});
        }
      });
    }

    this.assertEquals(given('alpha.infuse-reactor'), true);
    this.assertEquals(given('contextual.restart-extraction'), false);
    this.assertEquals(unlocked.some(([entry]) => entry === 'codex.hoag-incident'), true);
  });

  aLostRunIsRestartedOnceTest = new DTest('aLostRunIsRestartedOnceTest', function() {
    const {gameState} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'trigger.intro': NOW}});
    const {engine} = makeEngine(store, gameState);
    const show = (category, extra) => {
      gameState.production = [makeProduction(category, extra)];
      engine.recordProduction();
      engine.evaluate();
    };

    for (const [category, id] of [['MINE', 'contextual.restart-extraction'], ['REFINE', 'contextual.restart-refinement']]) {
      // A run never started, or paid out, was not lost.
      show(category, {});
      show(category, {solved_today: true});
      this.assertEquals(has(store.state, id, 'a'), false);

      show(category, {progress_reset: true});
      this.assertEquals(has(store.state, id, 'a'), true);
      this.assertEquals(has(store.state, id, 'c'), false);
      show(category, {solved_today: true, progress: 1});
      this.assertEquals(has(store.state, id, 'c'), true);
    }
  });

  stepsBehindAnOlderAlphaOreAreFilledInSilentlyTest = new DTest('stepsBehindAnOlderAlphaOreAreFilledInSilentlyTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    keyPlayer.structs['5-3'] = makeStruct('5-3', 'Ore Refinery');
    // Mined and refined, and caught up, before the daily steps had objectives.
    const old = ['alpha.deploy-extractor', 'alpha.extract-ore', 'alpha.deploy-refinery', 'alpha.refine-ore'];
    const store = makeStore({v: 1, e: 0,
      s: {catchup: NOW, 'trigger.intro': NOW, 'fact.mined': NOW, 'fact.refined': NOW,
        ...Object.fromEntries(old.flatMap(id => [[`dlg.${id}.a`, NOW], [`dlg.${id}.c`, NOW]]))},
      o: {...Object.fromEntries(old.map(id => [id, {a: NOW, c: NOW, d: NOW}])), 'alpha.infuse-reactor': {a: NOW}},
    });
    const {engine, ticks} = makeEngine(store, gameState);
    const director = new DialogueDirector({gameState, store, mapDialogue: {}, isMapClear: () => true, locks: null});

    engine.evaluate();

    for (const id of ['alpha.locate-ore', 'alpha.mining-laser', 'alpha.prep-clean-room', 'alpha.purify-ore']) {
      this.assertEquals(has(store.state, id, 'c') && has(store.state, id, 'd'), true);
    }
    this.assertEquals(ObjectivesOffcanvas.rows(store.state).completed.length, 0);
    this.assertEquals(director.pendingBatches().some(batch => /locate|laser|clean|grid|load|bath|purify/.test(batch.key)), false);
    // Only Deploy a Tank, given now that Locate Ore is, is news.
    this.assertArrayEquals(ticks, ['Objectives Updated']);
    this.assertEquals(engine.evaluate(), 0);
  });

  emptyPanelSaysSoTest = new DTest('emptyPanelSaysSoTest', function() {
    const {gameState} = makeWorld();
    const panel = new ObjectivesOffcanvas(gameState, {store: makeStore(), isDisclosed: () => false});
    this.assertEquals(panel.renderHTML().includes('No current objectives.'), true);
  });

  combatObjectivesReadTheGameStateTest = new DTest('combatObjectivesReadTheGameStateTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'trigger.intro': NOW}, o: {
      'alpha.deploy-extractor': {a: NOW, c: NOW}, 'alpha.locate-ore': {a: NOW}, 'combat.deploy-tank': {a: NOW},
    }});
    const {engine} = makeEngine(store, gameState);

    keyPlayer.structs['5-4'] = makeStruct('5-4', 'Tank');
    engine.evaluate();
    this.assertEquals(has(store.state, 'combat.defend-cmd-ship', 'a'), true);
    this.assertEquals(has(store.state, 'combat.defend-cmd-ship', 'c'), false);

    // A defender assigned on a raided planet still lands in the player's structs.
    keyPlayer.structs['5-4'].protected_struct_id = '5-1';
    engine.evaluate();
    this.assertEquals(has(store.state, 'combat.defend-cmd-ship', 'c'), true);
    this.assertEquals(store.state.o['combat.move-cmd-ship'].x.cmdAmbit, 'space');

    keyPlayer.structs['5-1'].operating_ambit = 'land';
    engine.evaluate();
    this.assertEquals(has(store.state, 'combat.move-cmd-ship', 'c'), true);
    this.assertEquals(has(store.state, 'combat.planetary-defenses', 'a'), true);

    keyPlayer.structs['5-5'] = makeStruct('5-5', 'Planetary Defense Cannon');
    engine.evaluate();
    this.assertEquals(has(store.state, 'combat.planetary-defenses', 'c'), true);
    this.assertEquals(has(store.state, 'combat.raid-steal-ore', 'a'), true);
  });

  contextualObjectivesTest = new DTest('contextualObjectivesTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'trigger.intro': NOW}});
    const {engine} = makeEngine(store, gameState);

    // CMD Ship lost, then rebuilt.
    engine.onStructDestroyed({owner: '1-999', wasCommandShip: true});
    this.assertEquals(has(store.state, 'contextual.new-cmd-ship', 'a'), false);
    keyPlayer.structs['5-1'].isDestroyed = () => true;
    engine.onStructDestroyed({owner: '1-101', wasCommandShip: true});
    this.assertEquals(has(store.state, 'contextual.new-cmd-ship', 'a'), true);
    keyPlayer.structs['5-9'] = makeStruct('5-9', 'Command Ship');
    keyPlayer.fleet.command_struct = '5-9';
    engine.evaluate();
    this.assertEquals(has(store.state, 'contextual.new-cmd-ship', 'c'), true);

    // Planet depleted, then a new planet. As NewPlanetListener does it, the
    // player's planet_id changes before the new planet loads; picked up in that
    // gap, the objective still records the depleted planet.
    engine.recordFact('mined', NOW);
    keyPlayer.planet.undiscovered_ore = 0;
    keyPlayer.player.planet_id = '2-7';
    engine.evaluate();
    this.assertEquals(store.state.o['contextual.new-planet'].x.planetId, '2-1');
    this.assertEquals(has(store.state, 'contextual.new-planet', 'c'), false);
    keyPlayer.planet = {id: '2-7', undiscovered_ore: 5, name: 'Kepler'};
    engine.evaluate();
    this.assertEquals(has(store.state, 'contextual.new-planet', 'c'), true);

    // Jammed by a Cruiser, then a ballistic hit on it.
    keyPlayer.structs['5-4'] = makeStruct('5-4', 'Tank');
    const shot = (extra) => ({attackerStructId: '5-4', attackerStructType: 'Tank', weaponSystem: 'primaryWeapon',
      eventAttackShotDetail: [{targetStructType: 'Cruiser', targetHealthBefore: '3', targetHealthAfter: '3', evaded: false, ...extra}]});
    engine.onAttackResolved(shot({evaded: true, evadedCause: 'signalJamming'}));
    this.assertEquals(has(store.state, 'contextual.signal-jamming', 'a'), true);
    engine.onAttackResolved(shot({targetHealthAfter: '1'}));
    this.assertEquals(has(store.state, 'contextual.signal-jamming', 'c'), true);
  });

  attackResolvedEventCarriesItsDetailTest = new DTest('attackResolvedEventCarriesItsDetailTest', function() {
    // detail is read-only on CustomEvent; the event used to assign it and throw,
    // which also skipped clearing the attack lock after every attack.
    const detail = {attackerStructId: '5-4', eventAttackShotDetail: []};
    const event = new StructAttackResolvedEvent(detail);
    this.assertEquals(event.type, EVENTS.STRUCT_ATTACK_RESOLVED);
    this.assertEquals(event.detail, detail);
  });

  smartWeaponHitDoesNotCountTest = new DTest('smartWeaponHitDoesNotCountTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'trigger.intro': NOW, 'trigger.jammed': NOW}, o: {'contextual.signal-jamming': {a: NOW}}});
    const {engine} = makeEngine(store, gameState);
    keyPlayer.structs['5-6'] = makeStruct('5-6', 'Cruiser');

    engine.onAttackResolved({attackerStructId: '5-6', attackerStructType: 'Cruiser', weaponSystem: 'primaryWeapon',
      eventAttackShotDetail: [{targetStructType: 'Cruiser', targetHealthBefore: '3', targetHealthAfter: '1', evaded: false}]});
    this.assertEquals(has(store.state, 'contextual.signal-jamming', 'c'), false);
  });

  veteranCatchUpIsSilentTest = new DTest('veteranCatchUpIsSilentTest', function() {
    const {gameState} = makeWorld(); // on a fresh planet: only the CMD Ship stands
    const store = makeStore();
    const {engine, unlocked, ticks} = makeEngine(store, gameState);

    const result = engine.catchUp({
      mined: NOW - 5000, refined: NOW - 4000, seized: null, reactor_infused: null,
      struct_types: {'Command Ship': NOW, 'Ore Extractor': NOW, 'Ore Refinery': NOW, Tank: NOW},
    });

    this.assertEquals(result.veteran, true);
    this.assertEquals(result.completed >= 5, true);
    for (const id of ['alpha.deploy-extractor', 'alpha.extract-ore', 'alpha.deploy-refinery', 'alpha.refine-ore', 'combat.deploy-tank']) {
      this.assertEquals(has(store.state, id, 'c'), true);
      this.assertEquals(!!store.state.s[`dlg.${id}.c`], true);
      // Pre-filled from history, so already dismissed from the panel.
      this.assertEquals(has(store.state, id, 'd'), true);
    }
    this.assertEquals(ObjectivesOffcanvas.rows(store.state).completed.length, 0);
    // Still open, given silently: no acquisition dialogue for it later.
    this.assertEquals(has(store.state, 'alpha.infuse-reactor', 'a'), true);
    this.assertEquals(!!store.state.s['dlg.alpha.infuse-reactor.a'], true);
    this.assertEquals(!!store.state.s.catchup, true);
    this.assertEquals(!!store.state.f['deploy.field-generator'], true);
    this.assertEquals(unlocked.every(([, announce]) => announce === false), true);
    this.assertArrayEquals(ticks, ['Objectives Updated']);
    // The first objective's dialogue was skipped, so its hints are still to come.
    this.assertArrayEquals(engine.missedFirstObjectiveLines(), [OBJECTIVES_MENU_HINT, ...JOURNAL_INTRO]);
  });

  veteransHearTheFirstObjectiveHintsOnceTest = new DTest('veteransHearTheFirstObjectiveHintsOnceTest', function() {
    const {gameState} = makeWorld();
    // Caught up before this fix: the old hint keys were marked seen, and the veteran intro had no copy.
    const caughtUp = {
      catchup: NOW, intro: NOW, 'trigger.intro': NOW, arrival: NOW, 'veteran-intro': NOW,
      'objectives-menu-hint': NOW, 'journal-intro': NOW, 'journal-intro-portrait': NOW,
      'dlg.alpha.deploy-extractor.a': NOW, 'dlg.alpha.deploy-extractor.c': NOW,
    };
    const startWith = (s) => {
      const store = makeStore({v: 1, e: 0, s, o: {'alpha.deploy-extractor': {a: NOW, c: NOW, d: NOW}}});
      const {engine, sequences} = makeEngine(store, gameState);
      engine.ready = false;
      engine.start();
      engine.stop();
      return sequences;
    };

    const queued = startWith(caughtUp);
    this.assertEquals(queued.length, 1);
    this.assertArrayEquals(queued[0].steps, [OBJECTIVES_MENU_HINT, ...JOURNAL_INTRO]);
    this.assertEquals(OBJECTIVES_MENU_HINT.pointAt, POINT_AT.OBJECTIVES_BUTTON);

    // Heard them: never again.
    this.assertEquals(startWith({...caughtUp, 'hint.objectives-menu': NOW, 'hint.journal': NOW, 'hint.journal-portrait': NOW}).length, 0);

    // A new player hears the hint in the first objective's own dialogue, and the
    // Journal intro in its completion, which has not played yet.
    const newPlayer = {catchup: NOW, intro: NOW, 'trigger.intro': NOW, 'dlg.alpha.deploy-extractor.a': NOW, 'hint.objectives-menu': NOW};
    this.assertEquals(startWith(newPlayer).length, 0);
  });

  newPlayerCatchUpChangesNothingTest = new DTest('newPlayerCatchUpChangesNothingTest', function() {
    const {gameState} = makeWorld();
    const store = makeStore();
    const {engine} = makeEngine(store, gameState);

    const result = engine.catchUp({mined: null, refined: null, seized: null, reactor_infused: null, struct_types: {'Command Ship': NOW}});

    this.assertEquals(result.veteran, false);
    this.assertEquals(!!store.state.s.catchup, true);
    this.assertEquals(store.state.o, undefined);
    this.assertEquals(store.state.f, undefined);
  });

  burstsOfEventsEvaluateOnceTest = new DTest('burstsOfEventsEvaluateOnceTest', function() {
    const {gameState} = makeWorld();
    const store = makeStore();
    const queued = [];
    const {engine} = makeEngine(store, gameState);
    engine.defer = callback => queued.push(callback);
    let evaluations = 0;
    engine.evaluate = () => { evaluations++; return 0; };

    for (let i = 0; i < 100; i++) {
      engine.requestEvaluate();
    }
    queued.forEach(callback => callback());

    this.assertEquals(queued.length, 1);
    this.assertEquals(evaluations, 1);
  });

  directorPlaysInOrderAndSpacesAcquisitionsTest = new DTest('directorPlaysInOrderAndSpacesAcquisitionsTest', function() {
    const {gameState} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'dlg.alpha.deploy-extractor.a': NOW}, o: {
      'alpha.deploy-extractor': {a: NOW - 3000, c: NOW - 2000},
      'alpha.extract-ore': {a: NOW - 2000},
      'combat.deploy-tank': {a: NOW - 2000},
    }});
    let now = NOW;
    const director = new DialogueDirector({gameState, store, mapDialogue: {}, isMapClear: () => true, now: () => now, locks: null});
    director.enqueueSequence('intro', INTRO);

    const keys = director.pendingBatches().map(batch => batch.key);
    this.assertArrayEquals(keys, [
      'seq.intro',
      'dlg.alpha.deploy-extractor.c',
      'dlg.alpha.extract-ore.a',
      'dlg.combat.deploy-tank.a',
    ]);

    // Nothing announced yet: the first plays at once; one given with the last announced waits.
    this.assertEquals(director.spacingWait(director.pendingBatches()[2]), 0);
    director.lastAnnounced = {givenAt: NOW - 2000, endedAt: now};
    this.assertEquals(director.spacingWait(director.pendingBatches()[1]), 0);
    this.assertEquals(director.spacingWait(director.pendingBatches()[3]), ACQUISITION_SPACING_MS);
    // One given after it (unlocked since) does not.
    director.lastAnnounced = {givenAt: NOW - 3000, endedAt: now};
    this.assertEquals(director.spacingWait(director.pendingBatches()[3]), 0);
    director.lastAnnounced = {givenAt: NOW - 2000, endedAt: now};
    now += ACQUISITION_SPACING_MS;
    this.assertEquals(director.spacingWait(director.pendingBatches()[3]), 0);

    // Finishing a completion also marks its acquisition seen.
    director.pendingBatches()[1].finish();
    this.assertEquals(!!store.state.s['dlg.alpha.deploy-extractor.c'], true);
  });

  completedObjectivesSkipTheirAcquisitionLinesTest = new DTest('completedObjectivesSkipTheirAcquisitionLinesTest', function() {
    const {gameState} = makeWorld();
    const store = makeStore({v: 1, e: 0, o: {'alpha.deploy-refinery': {a: NOW, c: NOW}}});
    const director = new DialogueDirector({gameState, store, mapDialogue: {}, isMapClear: () => true, locks: null});

    this.assertArrayEquals(director.pendingBatches().map(batch => batch.key), ['dlg.alpha.deploy-refinery.c']);
  });

  mapGateTest = new DTest('mapGateTest', function() {
    const {gameState} = makeWorld();
    gameState.activeMapContainerId = MAP_CONTAINER_IDS.RAID;
    const original = document.getElementById;
    document.getElementById = () => null;
    try {
      this.assertEquals(DialogueDirector.isPlayerOnMap(gameState), false);
      gameState.activeMapContainerId = MAP_CONTAINER_IDS.ALPHA_BASE;
      this.assertEquals(DialogueDirector.isPlayerOnMap(gameState), true);
    } finally {
      document.getElementById = original;
    }
  });

  panelAndJournalOrderTest = new DTest('panelAndJournalOrderTest', function() {
    const told = ['alpha.extract-ore', 'combat.deploy-tank', 'alpha.deploy-extractor', 'alpha.deploy-refinery'];
    const state = {s: Object.fromEntries(told.map(id => [`dlg.${id}.a`, 1])), o: {
      'alpha.extract-ore': {a: 30},
      'combat.deploy-tank': {a: 20},
      'alpha.deploy-extractor': {a: 1, c: 10},
      'alpha.deploy-refinery': {a: 2, c: 5, d: 6},
    }};
    const {open, completed} = ObjectivesOffcanvas.rows(state);
    this.assertArrayEquals(open.map(definition => definition.id), ['combat.deploy-tank', 'alpha.extract-ore']);
    this.assertArrayEquals(completed.map(definition => definition.id), ['alpha.deploy-extractor']);
    this.assertArrayEquals(
      JournalObjectivesViewModel.completed(state).map(definition => definition.id),
      ['alpha.deploy-refinery', 'alpha.deploy-extractor']
    );
    this.assertEquals(ObjectivesOffcanvas.count(1), '01');
  });

  fieldGeneratorGateTest = new DTest('fieldGeneratorGateTest', function() {
    const previous = FeatureGates.stateProvider;
    try {
      FeatureGates.stateProvider = () => null;
      this.assertEquals(FeatureGates.isStructTypeAvailable('Field Generator'), true);
      FeatureGates.stateProvider = () => ({s: {catchup: NOW}});
      this.assertEquals(FeatureGates.isStructTypeAvailable('Field Generator'), false);
      this.assertEquals(FeatureGates.isStructTypeAvailable('Tank'), true);
      FeatureGates.stateProvider = () => ({s: {catchup: NOW}, f: {'deploy.field-generator': NOW}});
      this.assertEquals(FeatureGates.isStructTypeAvailable('Field Generator'), true);
      // With objectives off nothing could unlock the gate, so there is none.
      FeatureGates.stateProvider = () => ({s: {catchup: NOW}});
      this.assertEquals(FeatureGates.isStructTypeAvailable('Field Generator', false), true);
    } finally {
      FeatureGates.stateProvider = previous;
    }
  });
  prerequisitesFormNoCyclesTest = new DTest('prerequisitesFormNoCyclesTest', function() {
    const visiting = new Set();
    const done = new Set();
    const visit = (id) => {
      if (done.has(id)) {
        return;
      }
      this.assertEquals(visiting.has(id), false);
      visiting.add(id);
      for (const requirement of OBJECTIVES_BY_ID.get(id).prerequisites) {
        if (requirement.id) {
          visit(requirement.id);
        }
      }
      visiting.delete(id);
      done.add(id);
    };
    OBJECTIVES.forEach(definition => visit(definition.id));
    this.assertEquals(done.size, OBJECTIVES.length);
  });

  startingWithoutACmdShipTriggersItsObjectiveTest = new DTest('startingWithoutACmdShipTriggersItsObjectiveTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    keyPlayer.structs['5-1'].isDestroyed = () => true;
    const store = makeStore({v: 1, e: 0, s: {catchup: NOW, intro: NOW, 'trigger.intro': NOW}});
    const {engine, sequences} = makeEngine(store, gameState);
    engine.ready = false;

    engine.start();
    try {
      this.assertEquals(!!store.state.s['trigger.cmd-ship-destroyed'], true);
      this.assertEquals(has(store.state, 'contextual.new-cmd-ship', 'a'), true);
      // The intro was already read, so nothing is queued again.
      this.assertEquals(sequences.length, 0);
    } finally {
      engine.stop();
    }
  });

  aShipThatHasNotLoadedIsNotLostTest = new DTest('aShipThatHasNotLoadedIsNotLostTest', async function() {
    const none = {command_struct: ''};
    const cases = [
      // Signup: the fleet is here, the ship is not in the history yet.
      {fleet: none, facts: {struct_types: {}}, lost: false},
      // In the history, but too new for its absence to mean anything.
      {fleet: none, facts: {struct_types: {'Command Ship': NOW - 60000}}, lost: false},
      // The fleet names a ship this page has not loaded.
      {fleet: {command_struct: '5-1'}, facts: {struct_types: {'Command Ship': NOW - 86400000}}, lost: false},
      // The ship reaches the page while its history is being read.
      {fleet: none, facts: {struct_types: {'Command Ship': NOW - 86400000}}, late: true, lost: false},
      // Lost while the page was closed: they had one yesterday.
      {fleet: none, facts: {struct_types: {'Command Ship': NOW - 86400000}}, lost: true},
    ];

    for (const {fleet, facts, late, lost} of cases) {
      const {gameState, keyPlayer} = makeWorld();
      const ship = keyPlayer.structs['5-1'];
      const arrive = () => {
        keyPlayer.fleet = {command_struct: '5-1'};
        keyPlayer.structs = {'5-1': ship};
      };
      keyPlayer.fleet = fleet;
      keyPlayer.structs = {};
      const store = makeStore({v: 1, e: 0, s: {catchup: NOW, arrival: NOW, intro: NOW, 'trigger.intro': NOW}});
      const {engine} = makeEngine(store, gameState);
      engine.ready = false;
      engine.guildAPI = {getObjectiveFacts: async () => {
        if (late) {
          arrive();
        }
        return facts;
      }};

      await engine.start();
      await settle();
      engine.stop();
      this.assertEquals(!!store.state.s['trigger.cmd-ship-destroyed'], lost);
      this.assertEquals(has(store.state, 'contextual.new-cmd-ship', 'a'), lost);

      // Its arrival is not the replacement of a ship nobody lost.
      arrive();
      engine.evaluate();
      this.assertEquals(has(store.state, 'contextual.new-cmd-ship', 'c'), lost);
    }
  });

  engineWaitsForABlockTest = new DTest('engineWaitsForABlockTest', async function() {
    const {engine} = makeEngine(makeStore(), makeWorld().gameState);
    const listeners = {};
    const addEventListener = window.addEventListener;
    window.addEventListener = (name, callback, options) => { listeners[name] = {callback, options}; };
    const lifecycle = new AbortController();
    let arrived = false;
    try {
      engine.nextBlock(lifecycle).then(() => { arrived = true; });
    } finally {
      window.addEventListener = addEventListener;
    }

    await settle();
    this.assertEquals(arrived, false);
    this.assertEquals(listeners[EVENTS.BLOCK_HEIGHT_CHANGED].options.signal, lifecycle.signal);
    listeners[EVENTS.BLOCK_HEIGHT_CHANGED].callback();
    await settle();
    this.assertEquals(arrived, true);
  });

  // A device clock 20 minutes fast must not make a new ship look long gone.
  commandShipAgeGoesByTheChainsClockTest = new DTest('commandShipAgeGoesByTheChainsClockTest', async function() {
    for (const [age, lost] of [[60000, false], [86400000, true]]) {
      const {gameState, keyPlayer} = makeWorld();
      keyPlayer.fleet = {command_struct: ''};
      keyPlayer.structs = {};
      gameState.currentBlockTime = null;
      const store = makeStore({v: 1, e: 0, s: {catchup: NOW, arrival: NOW, intro: NOW, 'trigger.intro': NOW}});
      const {engine} = makeEngine(store, gameState);
      engine.ready = false;
      engine.now = () => NOW + 20 * 60000;
      engine.guildAPI = {getObjectiveFacts: async () => ({struct_types: {'Command Ship': NOW - age}})};
      let blockArrives;
      engine.nextBlock = () => new Promise(resolve => { blockArrives = resolve; });

      await engine.start();
      await settle();
      this.assertEquals(!!store.state.s['trigger.cmd-ship-destroyed'], false);

      gameState.currentBlockTime = NOW;
      blockArrives();
      await settle();
      engine.stop();
      this.assertEquals(!!store.state.s['trigger.cmd-ship-destroyed'], lost);
    }
  });

  arrivalPlaysUntilItHasBeenSeenTest = new DTest('arrivalPlaysUntilItHasBeenSeenTest', async function() {
    const cases = [
      // New, with or without the tutorial, and again after a reload part way through.
      {seen: {}, plays: 'arrival,intro'},
      {seen: {arrival: NOW}, plays: 'intro'},
      {seen: {arrival: NOW, intro: NOW}, plays: ''},
      // Playing already, from before every new player got the briefing.
      {seen: {intro: NOW}, plays: ''},
    ];

    for (const {seen, plays} of cases) {
      const {gameState} = makeWorld();
      const store = makeStore({v: 1, e: 0, s: {catchup: NOW, ...seen}});
      const {engine, sequences} = makeEngine(store, gameState);
      engine.ready = false;

      await engine.start();
      engine.stop();
      this.assertEquals(sequences.map(sequence => sequence.id).join(), plays);
    }
  });

  aReplacementCmdShipHasNotMovedTest = new DTest('aReplacementCmdShipHasNotMovedTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {catchup: NOW, arrival: NOW, intro: NOW, 'trigger.intro': NOW}, o: {
      'combat.deploy-tank': {a: NOW, c: NOW}, 'combat.defend-cmd-ship': {a: NOW, c: NOW},
    }});
    const {engine} = makeEngine(store, gameState);
    engine.start();
    try {
      engine.evaluate();
      this.assertEquals(has(store.state, 'combat.move-cmd-ship', 'a'), true);

      // The ship in space is lost and its replacement is deployed on land.
      keyPlayer.structs = {'5-9': makeStruct('5-9', 'Command Ship', {operating_ambit: 'land'})};
      keyPlayer.fleet.command_struct = '5-9';
      engine.evaluate();
      this.assertEquals(has(store.state, 'combat.move-cmd-ship', 'c'), false);

      const moved = (struct, previousAmbit) => window.dispatchEvent(gameEvent(EVENTS.STRUCT_MOVED, {struct, previousAmbit}));
      moved(makeStruct('5-4', 'Tank'), 'air');
      this.assertEquals(has(store.state, 'combat.move-cmd-ship', 'c'), false);

      // Moving the replacement counts, even back to where the first one was.
      keyPlayer.structs['5-9'].operating_ambit = 'space';
      moved(keyPlayer.structs['5-9'], 'land');
      this.assertEquals(has(store.state, 'combat.move-cmd-ship', 'c'), true);
    } finally {
      engine.stop();
    }
  });

  anOreCountThatHasNotArrivedIsNotADepletedPlanetTest = new DTest('anOreCountThatHasNotArrivedIsNotADepletedPlanetTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {catchup: NOW, arrival: NOW, intro: NOW, 'trigger.intro': NOW}});
    const {engine} = makeEngine(store, gameState);

    keyPlayer.planet.undiscovered_ore = 0;
    engine.evaluate();
    this.assertEquals(has(store.state, 'contextual.new-planet', 'a'), false);

    engine.recordFact('mined', NOW);
    this.assertEquals(has(store.state, 'contextual.new-planet', 'a'), true);
  });

  gameEventsDriveTheEngineAndNothingIsLostBeforeStartTest = new DTest('gameEventsDriveTheEngineAndNothingIsLostBeforeStartTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {catchup: NOW, intro: NOW, 'trigger.intro': NOW}, o: {
      'alpha.deploy-extractor': {a: NOW, c: NOW}, 'alpha.extract-ore': {a: NOW},
    }});
    const {engine} = makeEngine(store, gameState);
    engine.ready = false;

    // Ore mined on another device arrives before this tab's engine is ready.
    engine.recordFact('mined', NOW - 1000);
    this.assertEquals(has(store.state, 'alpha.extract-ore', 'c'), false);

    // Other suites' components still listen on window and look up their elements.
    const getElementById = document.getElementById;
    document.getElementById = () => null;
    engine.start();
    try {
      this.assertEquals(has(store.state, 'alpha.extract-ore', 'c'), true);

      // Another player's ore count changing is ignored; the player's own is not.
      keyPlayer.planet.undiscovered_ore = 0;
      window.dispatchEvent(gameEvent(EVENTS.UNDISCOVERED_ORE_COUNT_CHANGED, {playerType: PLAYER_TYPES.RAID_ENEMY}));
      this.assertEquals(has(store.state, 'contextual.new-planet', 'a'), false);
      window.dispatchEvent(gameEvent(EVENTS.UNDISCOVERED_ORE_COUNT_CHANGED, {playerType: PLAYER_TYPES.PLAYER}));
      this.assertEquals(has(store.state, 'contextual.new-planet', 'a'), true);

      keyPlayer.player.planet_id = '2-7';
      keyPlayer.planet = {id: '2-7', undiscovered_ore: 5, name: 'Kepler'};
      window.dispatchEvent(gameEvent(EVENTS.PLAYER_PLANET_CHANGED));
      this.assertEquals(has(store.state, 'contextual.new-planet', 'c'), true);
    } finally {
      engine.stop();
    }

    // A stopped engine no longer listens.
    try {
      keyPlayer.structs['5-4'] = makeStruct('5-4', 'Tank');
      window.dispatchEvent(gameEvent(EVENTS.STRUCT_BUILT));
      this.assertEquals(has(store.state, 'combat.deploy-tank', 'c'), false);
    } finally {
      document.getElementById = getElementById;
    }
  });

  missedDialoguePlaysNextLoadWithThePlanetNameTest = new DTest('missedDialoguePlaysNextLoadWithThePlanetNameTest', async function() {
    const {gameState, keyPlayer} = makeWorld();
    keyPlayer.planet.name = 'Kepler <IV>';
    const store = makeStore({v: 1, e: 0, s: {'dlg.contextual.new-planet.a': NOW}, o: {
      'contextual.new-planet': {a: NOW - 10, c: NOW},
    }});
    const shown = [];

    // Completed while the map was covered, then the page was closed.
    const earlier = new DialogueDirector({gameState, store, mapDialogue: recordingDialogue(shown), isMapClear: () => false, locks: null});
    earlier.start();
    earlier.refresh();
    earlier.stop();
    this.assertEquals(shown.length, 0);

    const director = new DialogueDirector({gameState, store, mapDialogue: recordingDialogue(shown), isMapClear: () => true, locks: null});
    director.start();
    await director.refresh();
    director.stop();

    this.assertEquals(shown.length, 2);
    this.assertEquals(shown[0].includes('Kepler &lt;IV&gt;'), true);
    this.assertEquals(!!store.state.s['dlg.contextual.new-planet.c'], true);
  });

  interruptedDialogueResumesAtTheSameLineTest = new DTest('interruptedDialogueResumesAtTheSameLineTest', async function() {
    const {gameState} = makeWorld();
    const store = makeStore({v: 1, e: 0, o: {'contextual.new-planet': {a: NOW}}});
    const shown = [];
    let mapClear = true;
    const mapDialogue = recordingDialogue(shown, () => {
      if (shown.length === 2 && mapClear) {
        // A raid dialogue takes the panel on the second line.
        mapClear = false;
        return Promise.reject(new Error('interrupted'));
      }
      return Promise.resolve();
    });
    const director = new DialogueDirector({gameState, store, mapDialogue, isMapClear: () => mapClear, locks: null});
    director.start();

    await director.refresh();
    this.assertEquals(shown.length, 2);
    this.assertEquals(!!store.state.s?.['dlg.contextual.new-planet.a'], false);

    // The raid dialogue closes.
    mapClear = true;
    await director.refresh();
    director.stop();

    this.assertEquals(shown.length, 5);
    this.assertEquals(shown[2], shown[1]);
    this.assertEquals(!!store.state.s['dlg.contextual.new-planet.a'], true);
  });

  briefingNoticesWhenTheMenuMovesOnTest = new DTest('briefingNoticesWhenTheMenuMovesOnTest', function() {
    const observers = [];
    class FakeObserver {
      constructor(callback) { this.callback = callback; this.connected = true; observers.push(this); }
      observe() {}
      disconnect() { this.connected = false; }
      fire() { if (this.connected) { this.callback([]); } }
    }
    const classes = new Set();
    const layout = {classList: {contains: name => classes.has(name)}};
    let hasBriefing = true;
    const body = {querySelector: () => (hasBriefing ? {} : null)};

    let gone = 0;
    BriefingTemplate.watchUntilGone(layout, body, () => gone++, FakeObserver);
    observers[0].fire(); // the briefing's own changes
    this.assertEquals(gone, 0);
    hasBriefing = false; // the router showed another page
    observers[0].fire();
    observers[0].fire();
    this.assertEquals(gone, 1);

    const stop = BriefingTemplate.watchUntilGone(layout, body, () => gone++, FakeObserver);
    stop(); // answered with OK
    classes.add('hidden');
    observers[1].fire();
    this.assertEquals(gone, 1);

    // Without an observer (or the elements) it simply waits for OK.
    this.assertEquals(typeof BriefingTemplate.watchUntilGone(null, body, () => gone++, FakeObserver), 'function');
  });

  theObjectivesButtonWaitsForAToldObjectiveTest = new DTest('theObjectivesButtonWaitsForAToldObjectiveTest', function() {
    const id = OBJECTIVES[0].id;
    this.assertEquals(ObjectiveServices.showsObjectivesButton({v: 1, e: 0}), false);
    // Acquired, but its dialogue hasn't told the player yet.
    this.assertEquals(ObjectiveServices.showsObjectivesButton({v: 1, e: 0, o: {[id]: {a: NOW}}}), false);
    this.assertEquals(ObjectiveServices.showsObjectivesButton({v: 1, e: 0, o: {[id]: {a: NOW}}, s: {[`dlg.${id}.a`]: NOW}}), true);
    // The live check also counts an objective whose dialogue has begun.
    this.assertEquals(ObjectiveServices.showsObjectivesButton({v: 1, e: 0, o: {[id]: {a: NOW}}}, () => true), true);
  });

  anInterruptedBriefingTakesItsLineOffThePanelTest = new DTest('anInterruptedBriefingTakesItsLineOffThePanelTest', function() {
    const ours = () => {};
    const theirs = () => {};
    const {PANEL} = BriefingTemplate;
    // Fleet, Guild and Account never touch the panel, so our line is still up.
    this.assertEquals(BriefingTemplate.panelAfterInterruption(ours, '<p>line</p>', ours, '<p>line</p>'), PANEL.HIDE);
    // The next page wrote a line of its own but left our OK.
    this.assertEquals(BriefingTemplate.panelAfterInterruption(ours, '<p>line</p>', ours, '<p>theirs</p>'), PANEL.CLEAR_OK);
    // The next page set its own OK: the panel is theirs.
    this.assertEquals(BriefingTemplate.panelAfterInterruption(ours, '<p>line</p>', theirs, '<p>line</p>'), PANEL.LEAVE);
  });

  dialogueWaitsIfTheMapIsCoveredWhileTheLockIsGrantedTest = new DTest('dialogueWaitsIfTheMapIsCoveredWhileTheLockIsGrantedTest', async function() {
    const {gameState} = makeWorld();
    const store = makeStore({v: 1, e: 0, o: {'contextual.new-planet': {a: NOW}}});
    const shown = [];
    let mapClear = true;
    // The lock is granted later; a raid dialogue opens in between.
    const locks = {
      request: (name, options, callback) => Promise.resolve().then(() => {
        mapClear = false;
        return callback({name});
      }),
    };
    const director = new DialogueDirector({gameState, store, mapDialogue: recordingDialogue(shown), isMapClear: () => mapClear, locks});
    director.start();

    await director.refresh();
    this.assertEquals(shown.length, 0);
    this.assertEquals(director.playing, false);
    director.stop();
  });

  twoTabsPlayDialogueOnceTest = new DTest('twoTabsPlayDialogueOnceTest', async function() {
    const {gameState} = makeWorld();
    // Both tabs see the same synced state.
    const store = makeStore();
    let requests = 0;
    let held = false;
    const locks = {
      request: (name, options, callback) => {
        requests++;
        if (held) {
          return Promise.resolve(callback(null));
        }
        held = true;
        return Promise.resolve(callback({name})).finally(() => { held = false; });
      },
    };

    let release;
    const answered = new Promise(resolve => { release = resolve; });
    const shownA = [];
    const shownB = [];
    const timersB = manualTimers();
    const tabA = new DialogueDirector({gameState, store, mapDialogue: recordingDialogue(shownA, () => answered), isMapClear: () => true, locks});
    const tabB = new DialogueDirector({gameState, store, mapDialogue: recordingDialogue(shownB), isMapClear: () => true, locks, timers: timersB});
    // As the engine does: each tab queues the intro once its director has started.
    tabA.start();
    tabB.start();
    tabA.enqueueSequence('intro', INTRO);
    tabB.enqueueSequence('intro', INTRO);
    await settle();

    // B found the lock taken and waits, instead of asking again straight away.
    this.assertEquals(requests, 2);
    this.assertEquals(shownB.length, 0);
    this.assertArrayEquals(timersB.pending.map(timer => timer.delay), [LOCK_RETRY_MS]);

    release();
    await settle();
    this.assertEquals(!!store.state.s.intro, true);

    // B tries again after A has finished: the intro is already played.
    timersB.pending.shift().callback();
    tabA.stop();
    tabB.stop();
    this.assertEquals(shownB.length, 0);
    this.assertEquals(shownA.length, INTRO.length);
    this.assertEquals(requests, 2);
  });
  briefingReplacesTheMapLineTest = new DTest('briefingReplacesTheMapLineTest', async function() {
    const {gameState} = makeWorld();
    const store = makeStore();
    const calls = [];
    const mapDialogue = {
      show: () => { calls.push('line'); return Promise.resolve(); },
      hide: () => calls.push('hide'),
    };
    const briefing = {show: (screen) => { calls.push(screen); return Promise.resolve(); }};
    const director = new DialogueDirector({gameState, store, mapDialogue, briefing, closeBriefing: () => calls.push('close'), isMapClear: () => true, locks: null});
    director.start();
    director.enqueueSequence('arrival', ARRIVAL);
    await settle();
    director.stop();

    const firstScreen = calls.findIndex(call => call !== 'line' && call !== 'hide');
    this.assertEquals(firstScreen > 0, true);
    // The map line is taken down before the first briefing screen, not left over it.
    this.assertEquals(calls[firstScreen - 1], 'hide');
    this.assertEquals(calls.filter(call => call === 'hide').length, 2);
    this.assertEquals(calls.includes('close'), true);
    this.assertEquals(!!store.state.s.arrival, true);
  });
  sameMomentDialogueKeepsDefinitionOrderTest = new DTest('sameMomentDialogueKeepsDefinitionOrderTest', function() {
    const {gameState} = makeWorld();
    // One evaluation completed four objectives and gave a fifth at the same moment.
    const store = makeStore({v: 1, e: 0, o: {
      'combat.deploy-tank': {a: NOW, c: NOW},
      'alpha.refine-ore': {a: NOW, c: NOW},
      'alpha.deploy-extractor': {a: NOW, c: NOW},
      'alpha.infuse-reactor': {a: NOW},
      'alpha.extract-ore': {a: NOW, c: NOW},
    }});
    const director = new DialogueDirector({gameState, store, mapDialogue: {}, isMapClear: () => true, locks: null});

    this.assertArrayEquals(director.pendingBatches().map(batch => batch.key), [
      'dlg.alpha.deploy-extractor.c',
      'dlg.alpha.extract-ore.c',
      'dlg.alpha.refine-ore.c',
      'dlg.combat.deploy-tank.c',
      'dlg.alpha.infuse-reactor.a',
    ]);
  });
  openingTheMenuFollowsThePortraitLineTest = new DTest('openingTheMenuFollowsThePortraitLineTest', async function() {
    const {gameState} = makeWorld();
    const store = makeStore();
    const shown = [];
    let mapClear = true;
    const covered = () => {
      mapClear = false;
      return Promise.reject(new MapDialogueInterrupted(MapDialogueInterrupted.COVERED));
    };
    // The menu opens over the first showing of line 1, and over the portrait line.
    const mapDialogue = recordingDialogue(shown, () => ([1, 3].includes(shown.length) ? covered() : Promise.resolve()));
    const director = new DialogueDirector({gameState, store, mapDialogue, isMapClear: () => mapClear, locks: null});
    director.start();
    director.enqueueSequence('journal-intro-test', JOURNAL_INTRO);
    await settle();

    // A plain line comes back when the menu closes.
    this.assertEquals(shown.length, 1);
    mapClear = true;
    await director.refresh();
    await settle();

    // Line 1 again, then the portrait line, withdrawn by the menu it pointed at: done, not repeated.
    this.assertEquals(shown.length, 3);
    this.assertEquals(shown[1], shown[0]);
    this.assertEquals(!!store.state.s['hint.journal-portrait'], true);
    mapClear = true;
    await director.refresh();
    await settle();
    director.stop();

    this.assertEquals(shown.length, 3);
    this.assertEquals(!!store.state.s['journal-intro-test'], true);
  });
  objectivesJoinThePanelAsTheirDialogueBeginsTest = new DTest('objectivesJoinThePanelAsTheirDialogueBeginsTest', async function() {
    const {gameState} = makeWorld();
    // One completion gave two new objectives at the same moment.
    const store = makeStore({v: 1, e: 0, s: {
      'dlg.alpha.deploy-extractor.a': NOW - 9000,
      'dlg.alpha.deploy-extractor.c': NOW - 1000,
    }, o: {
      'alpha.deploy-extractor': {a: NOW - 9000, c: NOW},
      'alpha.extract-ore': {a: NOW},
      'combat.deploy-tank': {a: NOW},
    }});
    let now = NOW;
    const timers = manualTimers();
    const shown = [];
    let answerLine = null;
    const mapDialogue = recordingDialogue(shown, () => new Promise(resolve => {
      answerLine = resolve;
    }));
    const director = new DialogueDirector({gameState, store, mapDialogue, isMapClear: () => true, now: () => now, timers, locks: null});
    const listed = () => ObjectivesOffcanvas.rows(store.state, id => director.isDisclosed(id)).open.map(definition => definition.id);
    director.start();

    // Neither has been announced yet.
    this.assertArrayEquals(listed(), []);
    // The first is listed from its first line.
    const playing = director.refresh();
    await settle();
    this.assertArrayEquals(listed(), ['alpha.extract-ore']);

    while (director.playing) {
      answerLine();
      await settle();
    }
    await playing;
    this.assertArrayEquals(listed(), ['alpha.extract-ore']);
    this.assertEquals(!!store.state.s['dlg.alpha.extract-ore.a'], true);
    this.assertEquals(director.disclosing.size, 0);

    // The second waits 30 seconds before it is announced and listed.
    this.assertArrayEquals(timers.pending.map(timer => timer.delay), [ACQUISITION_SPACING_MS]);
    now += ACQUISITION_SPACING_MS;
    timers.pending.shift().callback();
    await settle();
    this.assertArrayEquals(listed(), ['alpha.extract-ore', 'combat.deploy-tank']);
    director.stop();
  });

  aCompletionDoesNotWaitBehindSpacedObjectivesTest = new DTest('aCompletionDoesNotWaitBehindSpacedObjectivesTest', async function() {
    const {gameState} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'dlg.alpha.extract-ore.a': NOW - 5000}, o: {
      'combat.deploy-tank': {a: NOW - 5000},
      'alpha.extract-ore': {a: NOW - 5000, c: NOW},
    }});
    const shown = [];
    const director = new DialogueDirector({
      gameState, store, mapDialogue: recordingDialogue(shown), isMapClear: () => true,
      now: () => NOW, timers: manualTimers(), locks: null,
    });
    director.start();
    // Extract Ore was just announced, so Deploy a Tank, given with it, waits...
    director.lastAnnounced = {givenAt: NOW - 5000, endedAt: NOW};

    await director.refresh();

    // ...but the completion that came in meanwhile plays now, and the wait still holds after it.
    this.assertEquals(!!store.state.s['dlg.alpha.extract-ore.c'], true);
    this.assertEquals(!!store.state.s['dlg.combat.deploy-tank.a'], false);
    director.stop();
  });

  dismissingKeepsThePanelOpenTest = new DTest('dismissingKeepsThePanelOpenTest', function() {
    const panel = {contains: () => false};
    // Dismiss re-rendered the panel, so its link is no longer inside it; the click's path still is.
    const dismissClick = {target: {}, composedPath: () => [{}, panel, {}]};
    const outsideClick = {target: {}, composedPath: () => [{}, {}]};

    this.assertEquals(SUIOffcanvas.isInside(dismissClick, panel), true);
    this.assertEquals(SUIOffcanvas.isInside(outsideClick, panel), false);
    this.assertEquals(SUIOffcanvas.isInside({target: {}}, {contains: () => true}), true);
  });
  historyReadsRecoverAndBelongToTheirSessionTest = new DTest('historyReadsRecoverAndBelongToTheirSessionTest', async function() {
    const {gameState} = makeWorld();
    const open = () => makeStore({v: 1, e: 0, s: {catchup: NOW, intro: NOW, 'trigger.intro': NOW}, o: {
      'alpha.deploy-extractor': {a: NOW, c: NOW}, 'alpha.extract-ore': {a: NOW},
    }});
    const mined = {mined: NOW - 5, refined: null, seized: null, reactor_infused: null};
    const getElementById = document.getElementById;
    document.getElementById = () => null;
    try {
      // 1. The read fails (offline), a retry is scheduled, and a GRASS reconnect reads again at once.
      let store = Object.assign(open(), {playerId: '1-101'});
      const calls = [];
      let fail = true;
      const timers = manualTimers();
      let engine = new ObjectiveEngine({
        gameState, store, timers,
        guildAPI: {getObjectiveFacts: (playerId, options) => {
          calls.push({playerId, ...options});
          return fail ? Promise.reject(new Error('offline')) : Promise.resolve(mined);
        }},
        director: {refresh() {}, enqueueSequence() {}},
        unlockJournalEntry: () => true, tick: () => {}, now: () => NOW,
      });
      engine.start();
      await settle();
      this.assertEquals(calls.length, 1);
      this.assertEquals(!!calls[0]?.signal, true);
      this.assertEquals(calls[0].playerId, '1-101');
      this.assertArrayEquals(timers.pending.map(timer => timer.delay), [5000]);
      this.assertEquals(has(store.state, 'alpha.extract-ore', 'c'), false);

      fail = false;
      window.dispatchEvent(gameEvent(EVENTS.GRASS_CONNECTED));
      await settle();
      this.assertEquals(calls.length, 2);
      this.assertEquals(has(store.state, 'alpha.extract-ore', 'c'), true);
      engine.stop();

      // 2. A read that comes back after the session ended is dropped.
      store = open();
      let answer;
      engine = new ObjectiveEngine({
        gameState, store, timers: manualTimers(),
        guildAPI: {getObjectiveFacts: () => new Promise(resolve => { answer = resolve; })},
        director: {refresh() {}, enqueueSequence() {}},
        unlockJournalEntry: () => true, tick: () => {}, now: () => NOW,
      });
      engine.start();
      await settle();
      engine.stop();
      answer(mined);
      await settle();
      this.assertEquals(!!store.state.s['fact.mined'], false);
      this.assertEquals(has(store.state, 'alpha.extract-ore', 'c'), false);
    } finally {
      document.getElementById = getElementById;
    }
  });
}
