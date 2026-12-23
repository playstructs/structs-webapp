import {DTest, DTestSuite} from "../framework/DTestFramework";
import {
  JOURNAL_ENTRIES,
  JOURNAL_LISTS,
  JOURNAL_SECTIONS,
  JOURNAL_UNLOCK,
  GAME_JOURNAL_ENTRIES,
  STRUCT_CODEX_ENTRIES
} from "../journal/JournalManifest";
import {JournalState} from "../journal/JournalState";
import {ObjectiveServices} from "../objectives/ObjectiveServices";
import {JournalEntryViewModel} from "../view_models/journal/JournalEntryViewModel";
import {JournalIndexViewModel} from "../view_models/journal/JournalIndexViewModel";
import {hasCopy} from "../i18n/Copy";
import journalIndex from "../../public/data/journal/en/index.json";

// Every entry file, bundled at build time so the test can see which exist.
const entryFiles = require.context('../../public/data/journal/en', false, /^\.\/(howto|codex)\..+\.json$/);
const ENTRY_DATA = new Map(entryFiles.keys().map(key => {
  const data = entryFiles(key);
  return [data.id, data];
}));

function services(state = {v: 1, e: 0}) {
  const applied = [];
  const ticks = [];
  const store = {
    state,
    isLoaded: () => true,
    getState() {
      return this.state;
    },
    apply(partial) {
      applied.push(partial);
      for (const [id, fields] of Object.entries(partial.j ?? {})) {
        this.state = {...this.state, j: {...(this.state.j ?? {}), [id]: {...(this.state.j?.[id] ?? {}), ...fields}}};
      }
      return true;
    },
  };
  const structTypes = {
    getStructTypeById: id => ({14: {type: 'Ore Extractor'}, 1: {type: 'Command Ship'}, 9: {type: 'Tank'}})[id],
  };
  const gameState = {structTypes, keyPlayers: {}};
  const journal = {getTitle: async id => journalIndex.titles[id]};
  const objectiveServices = new ObjectiveServices(gameState, {}, {store, journal, now: () => 1764600000000, tick: line => ticks.push(line)});
  objectiveServices.playerId = '1-101';
  return {objectiveServices, applied, ticks, store};
}

export class JournalTest extends DTestSuite {

  constructor() {
    super('JournalTest');
  }

  everyEntryHasContentAndATitleTest = new DTest('everyEntryHasContentAndATitleTest', function() {
    for (const id of JOURNAL_ENTRIES.keys()) {
      const data = ENTRY_DATA.get(id);
      this.assertEquals(!!data, true);
      this.assertEquals(typeof journalIndex.titles[id], 'string');
      this.assertEquals(data.blocks.length > 0, true);
    }
    // And no content file is left out of the manifest.
    for (const id of ENTRY_DATA.keys()) {
      this.assertEquals(JOURNAL_ENTRIES.has(id), true);
    }
  });

  sectionsMatchTheImportedOrderTest = new DTest('sectionsMatchTheImportedOrderTest', function() {
    for (const list of Object.values(JOURNAL_LISTS)) {
      const imported = journalIndex.lists[list].flatMap(section => section.ids);
      const manifest = JOURNAL_SECTIONS
        .filter(section => section.list === list)
        .flatMap(section => section.entries.map(entry => entry.id))
        .filter(id => !GAME_JOURNAL_ENTRIES.includes(id));
      this.assertArrayEquals(manifest, imported);
    }
    for (const section of JOURNAL_SECTIONS) {
      this.assertEquals(hasCopy(section.titleKey), true);
    }
  });

  startEntriesAreOpenAndReadTest = new DTest('startEntriesAreOpenAndReadTest', function() {
    const state = {v: 1, e: 0};
    const start = JOURNAL_ENTRIES.get('codex.naros-3-incident');
    const locked = JOURNAL_ENTRIES.get('howto.structs-basics');

    this.assertEquals(JournalState.isUnlocked(start, state), true);
    this.assertEquals(JournalState.isUnread(start, state), false);
    this.assertEquals(JournalState.isUnlocked(locked, state), false);
    this.assertEquals(JournalState.unreadCount(JOURNAL_LISTS.CODEX, state), 0);
    // A new player's How to Play has nothing in it yet.
    this.assertEquals(JournalState.visibleSections(JOURNAL_LISTS.HOWTO, state).length, 0);
    this.assertEquals(JournalState.canOpen('howto.structs-basics', state), false);
    this.assertEquals(JournalState.canOpen('no.such.entry', state), false);
  });

  unlockedEntriesAreNewUntilReadTest = new DTest('unlockedEntriesAreNewUntilReadTest', function() {
    const state = {v: 1, e: 0, j: {'howto.structs-basics': {u: 1764600000000}, 'howto.battery': {u: 1764600000000, r: 1764600100000}}};

    this.assertEquals(JournalState.unreadCount(JOURNAL_LISTS.HOWTO, state), 1);
    const sections = JournalState.visibleSections(JOURNAL_LISTS.HOWTO, state);
    this.assertEquals(sections.length, 1);
    this.assertArrayEquals(sections[0].entries.map(entry => entry.id), ['howto.structs-basics', 'howto.battery']);
  });

  firstBuildUnlocksItsCodexEntryButNotTheCommandShipTest = new DTest('firstBuildUnlocksItsCodexEntryButNotTheCommandShipTest', function() {
    this.assertEquals(STRUCT_CODEX_ENTRIES['Ore Extractor'], 'codex.ls-0-laser-sword-ore-extractor');
    this.assertEquals(STRUCT_CODEX_ENTRIES['Command Ship'], undefined);
    // Every other struct type has an entry.
    this.assertEquals(Object.keys(STRUCT_CODEX_ENTRIES).length, 21);

    const {objectiveServices, applied} = services();
    objectiveServices.onStructBuilt({owner: '1-101', type: 14});
    objectiveServices.onStructBuilt({owner: '1-101', type: 14});
    objectiveServices.onStructBuilt({owner: '1-101', type: 1});
    objectiveServices.onStructBuilt({owner: '1-101', type: 9});
    objectiveServices.onStructBuilt({owner: '1-999', type: 14});

    // Once each, not for the Command Ship, only for the player's own structs.
    this.assertEquals(applied.length, 2);
    this.assertEquals(applied[0].j['codex.ls-0-laser-sword-ore-extractor'].u, 1764600000000);
    this.assertEquals(applied[1].j['codex.br-9-breakaway-tank'].u, 1764600000000);
  });

  alreadyUnlockedRewardsAreSilentTest = new DTest('alreadyUnlockedRewardsAreSilentTest', function() {
    const {objectiveServices, applied} = services({v: 1, e: 0, j: {'howto.battery': {u: 1764500000000}}});

    this.assertEquals(objectiveServices.unlockJournalEntry('howto.battery', true), false);
    this.assertEquals(objectiveServices.unlockJournalEntry('codex.naros-3-incident', true), false);
    this.assertEquals(objectiveServices.unlockJournalEntry('howto.energy', true), true);
    this.assertEquals(applied.length, 1);
  });

  readingRecordsOnlyLockedEntriesOnceTest = new DTest('readingRecordsOnlyLockedEntriesOnceTest', function() {
    const {objectiveServices, applied} = services({v: 1, e: 0, j: {'howto.energy': {u: 1764500000000}}});

    objectiveServices.markRead('codex.naros-3-incident');
    objectiveServices.markRead('howto.energy');
    objectiveServices.markRead('howto.energy');

    this.assertEquals(applied.length, 1);
    this.assertEquals(applied[0].j['howto.energy'].r, 1764600000000);
  });

  entryBlocksRenderSafelyTest = new DTest('entryBlocksRenderSafelyTest', function() {
    this.assertEquals(
      JournalEntryViewModel.renderBlockHTML({type: 'p', text: 'Use **Ballistic** weapons.\nThen <b>win</b>.'}),
      '<p class="sui-text-paragraph">Use <span class="sui-text-warning">Ballistic</span> weapons.<br>Then &lt;b&gt;win&lt;/b&gt;.</p>'
    );
    // The site's italic names, and the blank line it puts between sections.
    this.assertEquals(
      JournalEntryViewModel.renderBlockHTML({type: 'p', text: '[[Chimera Missile]]\nSmart Weapon'}),
      '<p class="sui-text-paragraph"><span class="sui-text-accent">Chimera Missile</span><br>Smart Weapon</p>'
    );
    this.assertEquals(JournalEntryViewModel.renderBlockHTML({type: 'spacer'}), '<div class="journal-spacer" aria-hidden="true"></div>');
    // An image the site floats right sits right of its paragraph; a centred one is centred.
    this.assertEquals(
      JournalEntryViewModel.renderBlockHTML({type: 'icon-row', icon: '/img/journal/cheatsheet.png', width: 186, side: 'right', text: 'Example'})
        .includes('class="journal-icon-row journal-icon-row-right"'),
      true
    );
    this.assertEquals(
      JournalEntryViewModel.renderBlockHTML({type: 'image', src: '/img/journal/action-bar.png', width: 296, align: 'center'}),
      '<img class="journal-image journal-image-center" src="/img/journal/action-bar.png" alt="" style="width: 296px">'
    );
    this.assertEquals(
      JournalEntryViewModel.renderBlockHTML({type: 'image', src: '/img/journal/a"b.png', width: 256}),
      '<img class="journal-image" src="/img/journal/a&quot;b.png" alt="" style="width: 256px">'
    );
  });
  objectivesOffOpensRewardEntriesButKeepsTheBuildRuleTest = new DTest('objectivesOffOpensRewardEntriesButKeepsTheBuildRuleTest', function() {
    const state = {v: 1, e: 0};
    const howto = JOURNAL_ENTRIES.get('howto.weapon-types');          // an objective reward
    const commandShip = JOURNAL_ENTRIES.get('codex.command-ship');    // a reward, never unlocked by building
    const extractor = JOURNAL_ENTRIES.get('codex.ls-0-laser-sword-ore-extractor'); // first build unlocks it

    this.assertEquals(JournalState.isUnlocked(howto, state, true), false);
    this.assertEquals(JournalState.isUnlocked(howto, state, false), true);
    this.assertEquals(JournalState.isUnread(howto, state, false), false);
    this.assertEquals(JournalState.isUnlocked(commandShip, state, false), true);
    this.assertEquals(JournalState.isUnlocked(extractor, state, false), false);
    this.assertEquals(JournalState.isUnlocked(extractor, {j: {[extractor.id]: {u: 1764600000000}}}, false), true);

    const index = new JournalIndexViewModel({store: {getState: () => ({})}});
    const completed = {o: {'alpha.deploy-extractor': {a: 1, c: 2}}};
    this.assertEquals(index.visibleRows(completed, true).length, 3);
    this.assertEquals(index.visibleRows(completed, false).length, 2);
  });
}
