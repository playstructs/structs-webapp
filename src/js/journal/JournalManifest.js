/**
 * Every Journal entry, in display order, with how it unlocks.
 *
 * Entry content lives in public/data/journal/<locale>/<id>.json and titles in
 * that folder's index.json (imported from playstructs.com by
 * tools/journal/import-codex.cjs). This file decides structure only.
 *
 * unlock:
 *   'start'  open to every player from the beginning, and treated as already read
 *   'locked' hidden until state.j[id].u is set, by an objective reward or, when
 *            the entry names a structType, by the player's first build of it
 */

export const JOURNAL_LISTS = {
  HOWTO: 'howto',
  CODEX: 'codex',
};

export const JOURNAL_UNLOCK = {
  START: 'start',
  LOCKED: 'locked',
};

export const JOURNAL_LAYOUTS = {
  BASIC: 'basic',
  UNIT: 'unit',
};

const locked = (id, extra = {}) => ({id, unlock: JOURNAL_UNLOCK.LOCKED, ...extra});
const start = (id) => ({id, unlock: JOURNAL_UNLOCK.START});

/** @type {{list: string, id: string, titleKey: string, entries: object[]}[]} */
export const JOURNAL_SECTIONS = [
  {
    list: JOURNAL_LISTS.HOWTO, id: 'basics', titleKey: 'journal.section.basics', entries: [
      locked('howto.structs-basics'),
      locked('howto.alpha-matter'),
      locked('howto.battery'),
      locked('howto.energy'),
      locked('howto.action-bar'),
      locked('howto.battlegrounds'),
      locked('howto.fleet-structs'),
      locked('howto.planetary-structs'),
    ],
  },
  {
    list: JOURNAL_LISTS.HOWTO, id: 'combat-fundamentals', titleKey: 'journal.section.combat-fundamentals', entries: [
      locked('howto.weapon-types'),
      locked('howto.counter-attacks'),
      locked('howto.defending-structs'),
    ],
  },
  {
    list: JOURNAL_LISTS.HOWTO, id: 'raids', titleKey: 'journal.section.raids', entries: [
      locked('howto.raids-defense'),
      locked('howto.raids-offense'),
      locked('howto.planetary-defenses'),
    ],
  },
  {
    list: JOURNAL_LISTS.CODEX, id: 'galactic-history', titleKey: 'journal.section.galactic-history', entries: [
      locked('codex.alpha-star-council'),
      locked('codex.alpha-matter-and-galactic-development'),
      start('codex.history-of-alpha-mining'),
      start('codex.pre-alpha-species'),
      start('codex.naros-3-incident'),
      start('codex.hoag-incident'),
      locked('codex.alpha-mining-and-colonization'),
      locked('codex.alpha-matter-and-the-black-market'),
      locked('codex.raids-and-alpha-base-defense'),
      start('codex.keldar-insurgency'),
    ],
  },
  {
    list: JOURNAL_LISTS.CODEX, id: 'science-technology', titleKey: 'journal.section.science-technology', entries: [
      locked('codex.alpha-matter'),
      start('codex.space-distortion-field'),
      start('codex.smart-weapons'),
      start('codex.space-distortion-shell'),
      start('codex.ballistic-weapons'),
      start('codex.space-distortion-drive'),
      start('codex.signal-jamming'),
      start('codex.kinetic-shields'),
      start('codex.alpha-relay-web'),
      start('codex.alpha-base'),
    ],
  },
  {
    list: JOURNAL_LISTS.CODEX, id: 'structs-conglomerate', titleKey: 'journal.section.structs-conglomerate', entries: [
      locked('codex.overview'),
      locked('codex.first-contact'),
      start('codex.civilization-governance'),
      start('codex.structs-culture'),
      start('codex.structs-sentience'),
      start('codex.structs-military'),
    ],
  },
  {
    list: JOURNAL_LISTS.CODEX, id: 'struct-variants', titleKey: 'journal.section.struct-variants', entries: [
      // Every player has a Command Ship, so its entry comes from the Move the CMD Ship objective, not a build.
      locked('codex.command-ship', {layout: JOURNAL_LAYOUTS.UNIT, structType: 'Command Ship', unlockOnBuild: false}),
      locked('codex.ls-0-laser-sword-ore-extractor', {layout: JOURNAL_LAYOUTS.UNIT, structType: 'Ore Extractor'}),
      locked('codex.gr-3-greybox-ore-refinery', {layout: JOURNAL_LAYOUTS.UNIT, structType: 'Ore Refinery'}),
      locked('codex.field-generator', {layout: JOURNAL_LAYOUTS.UNIT, structType: 'Field Generator'}),
    ],
  },
];

/** Entries whose content is still being written (plan TODO-2); they may have no blocks. */
export const PENDING_JOURNAL_ENTRIES = ['codex.field-generator'];

/** @type {Map<string, object>} id => entry, with its list and section id added */
export const JOURNAL_ENTRIES = new Map(
  JOURNAL_SECTIONS.flatMap(section => section.entries.map(entry => [
    entry.id,
    {layout: JOURNAL_LAYOUTS.BASIC, ...entry, list: section.list, sectionId: section.id},
  ]))
);

/** Struct type name => the Codex entry its first build unlocks. */
export const STRUCT_CODEX_ENTRIES = Object.fromEntries(
  [...JOURNAL_ENTRIES.values()]
    .filter(entry => entry.structType && entry.unlockOnBuild !== false)
    .map(entry => [entry.structType, entry.id])
);
