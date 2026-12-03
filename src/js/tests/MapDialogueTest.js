import {DTest, DTestSuite} from "../framework/DTestFramework";
import {MAP_DIALOGUE_POSITIONS, MapDialogue, MapDialogueInterrupted} from "../framework/MapDialogue";
import {NotificationDialogue} from "../framework/NotificationDialogue";
import {NotificationDialogueShownEvent} from "../events/NotificationDialogueShownEvent";
import {EVENTS} from "../constants/Events";

class FakeClassList {
  constructor(...names) {
    this.names = new Set(names);
  }

  add(...names) {
    names.forEach(name => this.names.add(name));
  }

  remove(...names) {
    names.forEach(name => this.names.delete(name));
  }

  toggle(name, force) {
    const on = force === undefined ? !this.names.has(name) : force;
    if (on) {
      this.names.add(name);
    } else {
      this.names.delete(name);
    }
    return on;
  }

  contains(name) {
    return this.names.has(name);
  }

  [Symbol.iterator]() {
    return [...this.names][Symbol.iterator]();
  }
}

/**
 * Swaps in just enough of a document for MapDialogue and NotificationDialogue,
 * runs the test, and puts the runner's document back.
 */
function withFakeDom(test) {
  const elements = {};
  for (const id of [
    NotificationDialogue.dialoguePanelId,
    NotificationDialogue.dialogueBtnAId,
    NotificationDialogue.dialogueScreenId,
    NotificationDialogue.dialogueScreenContentId,
    NotificationDialogue.dialogueIndicatorContentId,
  ]) {
    elements[id] = {id, innerHTML: '', classList: new FakeClassList()};
  }
  elements[NotificationDialogue.dialoguePanelId].classList.add('hidden');

  const original = {getElementById: document.getElementById, body: document.body};
  document.getElementById = id => elements[id] ?? null;
  document.body = {classList: new FakeClassList()};
  try {
    test(elements);
  } finally {
    MapDialogue.current = null;
    document.getElementById = original.getElementById;
    document.body = original.body;
  }
}

export class MapDialogueTest extends DTestSuite {

  constructor() {
    super('MapDialogueTest');
  }

  showsALineAndResolvesOnOkTest = new DTest('showsALineAndResolvesOnOkTest', function() {
    withFakeDom((elements) => {
      const panel = elements[NotificationDialogue.dialoguePanelId];
      let settled = 'pending';

      MapDialogue.show('Deploy an Extractor.', {
        position: MAP_DIALOGUE_POSITIONS.BOTTOM,
        indicatorHTML: '<i class="icon-info"></i>',
      }).then(() => { settled = 'resolved'; });

      this.assertEquals(panel.classList.contains('hidden'), false);
      this.assertEquals(panel.classList.contains('map-dialogue'), true);
      this.assertEquals(document.body.classList.contains('map-dialogue-bottom'), true);
      this.assertEquals(elements[NotificationDialogue.dialogueScreenContentId].innerHTML, 'Deploy an Extractor.');
      this.assertEquals(elements[NotificationDialogue.dialogueIndicatorContentId].innerHTML, '<i class="icon-info"></i>');
      this.assertEquals(MapDialogue.isOpen(), true);

      NotificationDialogue.dialogueBtnAHandler();
      this.assertEquals(MapDialogue.isOpen(), false);

      MapDialogue.hide();
      this.assertEquals(panel.classList.contains('hidden'), true);
      this.assertEquals(panel.classList.contains('map-dialogue'), false);
      this.assertEquals(document.body.classList.contains('map-dialogue-bottom'), false);
      this.assertEquals(settled, 'pending'); // promise callbacks run after this synchronous test
    });
  });

  topPositionAndEnemyThemeTest = new DTest('topPositionAndEnemyThemeTest', function() {
    withFakeDom((elements) => {
      MapDialogue.show('Pirate Transmission', {position: MAP_DIALOGUE_POSITIONS.TOP, theme: 'enemy', okButton: false});

      this.assertEquals(elements[NotificationDialogue.dialoguePanelId].classList.contains('mod-top'), true);
      this.assertEquals(document.body.classList.contains('map-dialogue-top'), true);
      this.assertEquals(elements[NotificationDialogue.dialogueScreenId].classList.contains('sui-theme-enemy'), true);
      this.assertEquals(elements[NotificationDialogue.dialogueBtnAId].classList.contains('hidden'), true);

      MapDialogue.hide();
      this.assertEquals(elements[NotificationDialogue.dialogueBtnAId].classList.contains('hidden'), false);
    });
  });

  anotherDialogueInterruptsTest = new DTest('anotherDialogueInterruptsTest', function() {
    withFakeDom((elements) => {
      MapDialogue.init();
      let rejection = null;
      MapDialogue.show('A line', {}).catch(error => { rejection = error; });

      window.dispatchEvent(new NotificationDialogueShownEvent());

      this.assertEquals(MapDialogue.isOpen(), false);
      // The other dialogue owns the panel now, so it stays visible; only our layout is undone.
      this.assertEquals(elements[NotificationDialogue.dialoguePanelId].classList.contains('hidden'), false);
      this.assertEquals(elements[NotificationDialogue.dialoguePanelId].classList.contains('map-dialogue'), false);
      this.assertEquals(document.body.classList.contains('map-dialogue-bottom'), false);
      this.assertEquals(new MapDialogueInterrupted() instanceof Error, true);
    });
  });
  anInterruptingDialogueKeepsItsOkHandlerTest = new DTest('anInterruptingDialogueKeepsItsOkHandlerTest', function() {
    withFakeDom(() => {
      MapDialogue.init();
      MapDialogue.show('A line', {}).catch(() => {});

      // As NotificationDialogueSequence.start() does: its handler first, then the panel.
      let raidAnswered = false;
      const raidHandler = () => { raidAnswered = true; };
      NotificationDialogue.dialogueBtnAHandler = raidHandler;
      window.dispatchEvent(new NotificationDialogueShownEvent());

      this.assertEquals(MapDialogue.isOpen(), false);
      this.assertEquals(NotificationDialogue.dialogueBtnAHandler, raidHandler);
      NotificationDialogue.dialogueBtnAHandler();
      this.assertEquals(raidAnswered, true);
    });
  });

  aLineShownOverTheMenuIsWithdrawnAtOnceTest = new DTest('aLineShownOverTheMenuIsWithdrawnAtOnceTest', async function() {
    let shown;
    withFakeDom((elements) => {
      elements['menu-page-layout'] = {id: 'menu-page-layout', classList: new FakeClassList()};
      MapDialogue.init();
      shown = MapDialogue.show('A line', {});
      this.assertEquals(MapDialogue.isOpen(), false);
      this.assertEquals(elements[NotificationDialogue.dialoguePanelId].classList.contains('hidden'), true);
    });

    const error = await shown.then(() => null, rejection => rejection);
    this.assertEquals(error?.reason, MapDialogueInterrupted.COVERED);
  });

  coveringTheMapWithdrawsTheLineTest = new DTest('coveringTheMapWithdrawsTheLineTest', async function() {
    let shown;
    withFakeDom((elements) => {
      elements['menu-page-layout'] = {id: 'menu-page-layout', classList: new FakeClassList('hidden')};
      MapDialogue.init();
      shown = MapDialogue.show('A line', {});

      // Its own panel showing does not count as covering the map.
      window.dispatchEvent(new CustomEvent(EVENTS.MAP_COVERAGE_CHANGED));
      this.assertEquals(MapDialogue.isOpen(), true);

      // The player opens the menu.
      elements['menu-page-layout'].classList.remove('hidden');
      window.dispatchEvent(new CustomEvent(EVENTS.MAP_COVERAGE_CHANGED));
      this.assertEquals(MapDialogue.isOpen(), false);
      this.assertEquals(elements[NotificationDialogue.dialoguePanelId].classList.contains('hidden'), true);
      this.assertEquals(document.body.classList.contains('map-dialogue-bottom'), false);
    });

    const error = await shown.then(() => null, rejection => rejection);
    this.assertEquals(error instanceof MapDialogueInterrupted, true);
    this.assertEquals(error.reason, MapDialogueInterrupted.COVERED);
  });
}
