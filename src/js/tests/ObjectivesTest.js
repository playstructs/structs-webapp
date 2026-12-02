import {DTest, DTestSuite} from "../framework/DTestFramework";
import {OBJECTIVES, OBJECTIVES_BY_ID, ARRIVAL, INTRO, VETERAN_INTRO, JOURNAL_INTRO} from "../objectives/definitions/index";
import {conditionKinds, STRUCT_PREDICATES, CONTEXT_SOURCES} from "../objectives/conditions";
import {SPEAKER_PRESENTATION} from "../objectives/speakers";
import {ObjectiveEngine} from "../objectives/ObjectiveEngine";
import {ACQUISITION_SPACING_MS, DialogueDirector} from "../objectives/DialogueDirector";
import {FeatureGates} from "../objectives/FeatureGates";
import {emptyDocument, merge, sanitize} from "../objectives/ObjectiveStateMerge";
import {ObjectivesOffcanvas} from "../view_models/components/offcanvas/ObjectivesOffcanvas";
import {JournalObjectivesViewModel} from "../view_models/journal/JournalObjectivesViewModel";
import {BriefingTemplate} from "../view_models/templates/BriefingTemplate";
import {JOURNAL_ENTRIES, JOURNAL_UNLOCK} from "../journal/JournalManifest";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {hasCopy, PENDING_COPY, t} from "../i18n/Copy";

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

function makeWorld() {
  const structs = {'5-1': makeStruct('5-1', 'Command Ship', {operating_ambit: 'space'})};
  const keyPlayer = {
    id: '1-101',
    player: {planet_id: '2-1'},
    planet: {undiscovered_ore: 5, name: 'Hoag'},
    fleet: {command_struct: '5-1'},
    structs,
    isCommandStructAlive() {
      const ship = this.structs[this.fleet.command_struct];
      return !!ship && ship.isBuilt() && !ship.isDestroyed();
    },
  };
  const gameState = {
    keyPlayers: {[PLAYER_TYPES.PLAYER]: keyPlayer},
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
      enqueueSequence: (id, steps, onEnd) => sequences.push({id, onEnd}),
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
    [...ARRIVAL, ...INTRO, ...VETERAN_INTRO, ...JOURNAL_INTRO].forEach(checkStep);
    this.assertEquals(OBJECTIVES.length, 14);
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
    this.assertArrayEquals(unlocked.map(([entry]) => entry), ['howto.battlegrounds']);
    this.assertEquals(ticks.at(-1), 'Objectives Updated');

    keyPlayer.structs['5-2'] = makeStruct('5-2', 'Ore Extractor');
    engine.evaluate();
    this.assertEquals(has(store.state, 'alpha.deploy-extractor', 'c'), true);
    this.assertEquals(has(store.state, 'alpha.extract-ore', 'a'), true);
    // The Tank needs Extract Ore to have been given, which happens in the same pass.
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
    this.assertEquals(has(store.state, 'alpha.refine-ore', 'a'), true);
    this.assertEquals(has(store.state, 'alpha.refine-ore', 'c'), false);

    engine.recordFacts({refined: NOW, reactor_infused: NOW, seized: null, mined: NOW});
    this.assertEquals(has(store.state, 'alpha.infuse-reactor', 'c'), true);
    this.assertEquals(store.state.f['deploy.field-generator'] > 0, true);
  });

  combatObjectivesReadTheGameStateTest = new DTest('combatObjectivesReadTheGameStateTest', function() {
    const {gameState, keyPlayer} = makeWorld();
    const store = makeStore({v: 1, e: 0, s: {'trigger.intro': NOW}, o: {
      'alpha.deploy-extractor': {a: NOW, c: NOW}, 'alpha.extract-ore': {a: NOW}, 'combat.deploy-tank': {a: NOW},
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

    // Planet depleted, then a new planet.
    keyPlayer.planet.undiscovered_ore = 0;
    engine.evaluate();
    this.assertEquals(store.state.o['contextual.new-planet'].x.planetId, '2-1');
    keyPlayer.player.planet_id = '2-7';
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

    // A completion is followed at once; a second acquisition waits.
    director.lastEnded = {at: now, kind: 'completion'};
    this.assertEquals(director.spacingWait(director.pendingBatches()[2]), 0);
    director.lastEnded = {at: now, kind: 'acquisition'};
    this.assertEquals(director.spacingWait(director.pendingBatches()[3]), ACQUISITION_SPACING_MS);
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
    const state = {o: {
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
    } finally {
      FeatureGates.stateProvider = previous;
    }
  });
}
