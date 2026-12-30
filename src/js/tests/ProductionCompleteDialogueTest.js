import {DTest, DTestSuite} from "../framework/DTestFramework";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {NOTIFICATION_DIALOGUE_SEQUENCES} from "../constants/NotificationDialogueSequences";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {NotificationDialogueSequenceFactory} from "../factories/NotificationDialogueSequenceFactory";
import {NotificationDialogue} from "../framework/NotificationDialogue";
import {NotificationDialogueSequence} from "../framework/NotificationDialogueSequence";
import {NotificationDialogueSequenceStep} from "../framework/NotificationDialogueSequenceStep";
import {Ticker} from "../framework/Ticker";
import {ProductionCompleteListener} from "../grass_listeners/ProductionCompleteListener";
import {ProductionCompleteDialogueManager} from "../managers/ProductionCompleteDialogueManager";
import {SUIOffcanvas} from "../sui/SUIOffcanvas";

const {EXTRACTION_COMPLETE, REFINEMENT_COMPLETE} = NOTIFICATION_DIALOGUE_SEQUENCES;

/** Shaped like structs-pg's INVENTORY_NOTIFY, amounts as in real rows of 2026-12-30. */
function minedMessage(overrides = {}) {
  return {
    subject: 'structs.inventory.ore.0-1.1-101.structs1player',
    category: 'mined',
    action: 'mined',
    direction: 'credit',
    denom: 'ore',
    amount: 1,
    amount_p: 1,
    player_id: '1-101',
    ...overrides,
  };
}

function refinedMessage(overrides = {}) {
  return minedMessage({
    subject: 'structs.inventory.ualpha.0-1.1-101.structs1player',
    category: 'refined',
    action: 'refined',
    denom: 'ualpha',
    amount_p: 1000000,
    ...overrides,
  });
}

function makeGameState(playerId = '1-101') {
  return {keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: playerId}}};
}

/**
 * Runs a test with the real dialogue classes on a stand-in page. It has its own
 * events, as the window's would also wake the dialogues of other suites' async
 * tests; for the same reason the test must be synchronous: flush() runs what the
 * manager deferred.
 */
function withPage(test) {
  const elements = {};
  const makeElement = (id, ...classNames) => {
    const names = new Set(classNames);
    elements[id] = {
      innerHTML: '',
      classList: {
        add: (...added) => added.forEach(name => names.add(name)),
        remove: (...removed) => removed.forEach(name => names.delete(name)),
        contains: name => names.has(name),
        [Symbol.iterator]: () => [...names][Symbol.iterator](),
      },
    };
  };
  makeElement(NotificationDialogue.dialoguePanelId, 'hidden');
  makeElement(NotificationDialogue.dialogueScreenId);
  makeElement(NotificationDialogue.dialogueScreenContentId);
  makeElement(NotificationDialogue.dialogueIndicatorContentId);
  makeElement('hud-container');
  makeElement('menu-page-layout', 'hidden');
  makeElement('loading-screen', 'hidden');
  makeElement('sui-offcanvas', 'hidden');

  const handlers = {};
  const original = {
    getElementById: document.getElementById,
    removeEventListener: document.removeEventListener,
    addEventListener: window.addEventListener,
    dispatchEvent: window.dispatchEvent,
    ticker: Ticker.instance,
  };
  document.getElementById = id => elements[id] ?? null;
  document.removeEventListener = () => {};
  window.addEventListener = (type, handler) => (handlers[type] ??= []).push(handler);
  window.dispatchEvent = event => (handlers[event.type] ?? []).forEach(handler => handler(event));
  Ticker.instance = null;

  try {
    const gameState = {...makeGameState(), activeMapContainerId: MAP_CONTAINER_IDS.ALPHA_BASE};
    let listener = null;
    let deferred = [];
    new ProductionCompleteDialogueManager(
      gameState,
      {registerListener: registered => { listener = registered; }},
      {defer: callback => deferred.push(callback)}
    ).init();

    const sidePanel = new SUIOffcanvas();
    sidePanel.offcanvasElm = elements['sui-offcanvas'];

    const isOpen = id => !elements[id].classList.contains('hidden');
    test({
      gameState,
      receive: message => listener.handler(message),
      flush: () => {
        const callbacks = deferred;
        deferred = [];
        callbacks.forEach(callback => callback());
      },
      /** As MenuPage.open() and close() do. */
      setMenuOpen: (open) => {
        elements['menu-page-layout'].classList[open ? 'remove' : 'add']('hidden');
        Ticker.refresh();
      },
      openSidePanel: () => sidePanel.unhide(),
      closeSidePanel: () => sidePanel.close(),
      pressOk: () => NotificationDialogue.dialogueBtnAHandler(),
      isHUDShown: () => isOpen('hud-container'),
      /** The first word of the open dialogue, or null. */
      shown: () => (isOpen(NotificationDialogue.dialoguePanelId)
        ? elements[NotificationDialogue.dialogueScreenContentId].innerHTML.replace(/<[^>]+>/g, '').split(' ')[0]
        : null),
    });
  } finally {
    document.getElementById = original.getElementById;
    document.removeEventListener = original.removeEventListener;
    window.addEventListener = original.addEventListener;
    window.dispatchEvent = original.dispatchEvent;
    Ticker.instance = original.ticker;
    NotificationDialogue.clearDialogueBtnAHandler();
  }
}

/** Another dialogue, such as a raid result. */
function makeRaidResult(onEnd = () => {}) {
  const sequence = new NotificationDialogueSequence();
  sequence.dialogueSequence = [new NotificationDialogueSequenceStep('', 'Victory!')];
  sequence.actionOnSequenceEnd = onEnd;
  return sequence;
}

export class ProductionCompleteDialogueTest extends DTestSuite {

  constructor() {
    super('ProductionCompleteDialogueTest');
  }

  reportsOnlyFinishedProductionTest = new DTest('reportsOnlyFinishedProductionTest', function(params) {
    const seen = [];
    new ProductionCompleteListener(makeGameState(params.playerId), (...args) => seen.push(args)).handler(params.message);
    this.assertEquals(JSON.stringify(seen), JSON.stringify(params.expected));
  }, () => [
    {playerId: '1-101', message: minedMessage(), expected: [[EXTRACTION_COMPLETE, {alphaOreGained: 1}]]},
    // Whole units, not the ualpha in amount_p.
    {playerId: '1-101', message: refinedMessage(), expected: [[REFINEMENT_COMPLETE, {alphaMatterGained: 1}]]},
    // The ore a refinement uses up.
    {playerId: '1-101', message: refinedMessage({direction: 'debit', denom: 'ore'}), expected: []},
    // Ore taken in a raid has its own dialogue.
    {playerId: '1-101', message: minedMessage({category: 'seized', action: 'seized'}), expected: []},
    {playerId: '1-101', message: minedMessage({player_id: '1-999'}), expected: []},
    {playerId: null, message: minedMessage({player_id: null}), expected: []},
  ]);

  showsTheDesignedCopyTest = new DTest('showsTheDesignedCopyTest', function(params) {
    const [step, ...others] = new NotificationDialogueSequenceFactory().make(params.name, params.params).dialogueSequence;
    this.assertEquals(others.length, 0);
    this.assertEquals(step.screenContent.replace(/<[^>]+>/g, ''), params.text);
    this.assertEquals(step.indicatorContent.includes(`src="${params.image}"`), true);
  }, () => [
    {
      name: EXTRACTION_COMPLETE,
      params: {alphaOreGained: 1},
      text: 'Extraction Complete! +1 Alpha Ore is ready to refine.',
      image: '/img/alpha-extracted-animation.gif',
    },
    {
      name: REFINEMENT_COMPLETE,
      params: {alphaMatterGained: 1},
      text: 'Refinement Complete! +1 Alpha Matter added to inventory.',
      image: '/img/alpha-refined-animation.gif',
    },
  ]);

  waitsForAClearMapAndShowsInOrderTest = new DTest('waitsForAClearMapAndShowsInOrderTest', function() {
    withPage((page) => {
      page.setMenuOpen(true);
      page.receive(minedMessage());
      page.receive(refinedMessage());
      page.flush();
      this.assertEquals(page.shown(), null);

      page.setMenuOpen(false);
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');

      page.pressOk();
      page.flush();
      this.assertEquals(page.shown(), 'Refinement');

      page.pressOk();
      page.flush();
      this.assertEquals(page.shown(), null);
      this.assertEquals(page.isHUDShown(), true);
    });
  });

  waitsForThePlayersOwnMapTest = new DTest('waitsForThePlayersOwnMapTest', function() {
    withPage((page) => {
      page.gameState.activeMapContainerId = MAP_CONTAINER_IDS.RAID;
      page.receive(minedMessage());
      page.flush();
      this.assertEquals(page.shown(), null);

      // The way back is the Fleet page's card, which closes the menu.
      page.setMenuOpen(true);
      page.gameState.activeMapContainerId = MAP_CONTAINER_IDS.ALPHA_BASE;
      page.setMenuOpen(false);
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');
    });
  });

  waitsForTheSidePanelToCloseTest = new DTest('waitsForTheSidePanelToCloseTest', function() {
    withPage((page) => {
      // The player watches the progress bar as the extraction finishes.
      page.openSidePanel();
      page.receive(minedMessage());
      page.flush();
      this.assertEquals(page.shown(), null);

      // Something else reporting a clear map does not let it out early.
      page.setMenuOpen(false);
      page.flush();
      this.assertEquals(page.shown(), null);

      page.closeSidePanel();
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');
    });
  });

  menuOpeningAfterARaidRequeuesItTest = new DTest('menuOpeningAfterARaidRequeuesItTest', function() {
    withPage((page) => {
      // The raid ends while the player looks at their own planet.
      makeRaidResult().start();
      page.receive(minedMessage());
      page.receive(refinedMessage());
      page.flush();
      this.assertEquals(page.shown(), 'Victory!');

      // The fleet is being read, so the menu is not open yet.
      page.pressOk();
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');

      page.setMenuOpen(true);
      page.flush();
      this.assertEquals(page.shown(), null);
      this.assertEquals(page.isHUDShown(), true);

      // Back in its place, ahead of the one that was already waiting.
      page.setMenuOpen(false);
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');
      page.pressOk();
      page.flush();
      this.assertEquals(page.shown(), 'Refinement');
    });
  });

  givesWayToAnotherDialogueTest = new DTest('givesWayToAnotherDialogueTest', function() {
    withPage((page) => {
      page.receive(minedMessage());
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');

      let raidEnded = false;
      makeRaidResult(() => { raidEnded = true; }).start();
      page.flush();
      this.assertEquals(page.shown(), 'Victory!');

      page.pressOk();
      this.assertEquals(raidEnded, true);
      page.flush();
      this.assertEquals(page.shown(), 'Extraction');
      page.pressOk();
      page.flush();
      this.assertEquals(page.shown(), null);
    });
  });

  dropsAnotherPlayersCompletionTest = new DTest('dropsAnotherPlayersCompletionTest', function() {
    withPage((page) => {
      page.setMenuOpen(true);
      page.receive(minedMessage());
      page.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id = '1-202';
      page.setMenuOpen(false);
      page.flush();
      this.assertEquals(page.shown(), null);
    });
  });
}
