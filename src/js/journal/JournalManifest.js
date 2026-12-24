/**
 * Every Journal entry, in display order, with how it unlocks.
 *
 * Entry content lives in public/data/journal/<locale>/<id>.json and titles in
 * that folder's index.json (imported from playstructs.com by
 * tools/journal/import-codex.cjs). This file decides structure only.
 *
 * Struct entries the site lacks were written for the game from the Design
 * System's struct pages (Figma Structs Design System 6947:128940, 6412:337267);
 * they are marked gameOnly, which the importer leaves alone.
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
/** A struct's Codex entry, unlocked by its first build. */
const struct = (id, structType, extra = {}) => locked(id, {layout: JOURNAL_LAYOUTS.UNIT, structType, ...extra});
/** The same, for a struct the site has no entry for. */
const gameStruct = (id, structType) => struct(id, structType, {gameOnly: true});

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
      locked('codex.hoag-incident'),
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
      struct('codex.command-ship', 'Command Ship', {unlockOnBuild: false}),
      struct('codex.ls-0-laser-sword-ore-extractor', 'Ore Extractor'),
      struct('codex.gr-3-greybox-ore-refinery', 'Ore Refinery'),
      // Planetary, then fleet, each in struct type order.
      gameStruct('codex.t70-shieldwall-orbital-shield-generator', 'Orbital Shield Generator'),
      gameStruct('codex.ob-6-observer-jamming-satellite', 'Jamming Satellite'),
      gameStruct('codex.hs-99-hardshell-ore-bunker', 'Ore Bunker'),
      gameStruct('codex.lk-7-lookout-planetary-defense-cannon', 'Planetary Defense Cannon'),
      gameStruct('codex.field-generator', 'Field Generator'),
      gameStruct('codex.hs-5-homestead-continental-power-plant', 'Continental Power Plant'),
      gameStruct('codex.cs-8-constellation-world-engine', 'World Engine'),
      gameStruct('codex.ct-c-cataclysm-battleship', 'Battleship'),
      gameStruct('codex.gb-1-gambit-starfighter', 'Starfighter'),
      gameStruct('codex.sk-4-skylight-frigate', 'Frigate'),
      gameStruct('codex.sq-11-squall-pursuit-fighter', 'Pursuit Fighter'),
      gameStruct('codex.rt-4-rolling-thunder-stealth-bomber', 'Stealth Bomber'),
      gameStruct('codex.skmr-skimmer-high-altitude-interceptor', 'High Altitude Interceptor'),
      gameStruct('codex.ac-4-archer-mobile-artillery', 'Mobile Artillery'),
      gameStruct('codex.br-9-breakaway-tank', 'Tank'),
      gameStruct('codex.lg-5-longshot-sam-launcher', 'SAM Launcher'),
      gameStruct('codex.hd-44-hydra-ocean-cruiser', 'Cruiser'),
      gameStruct('codex.kr-3-kraken-destroyer', 'Destroyer'),
      gameStruct('codex.lv-2-leviathan-submersible', 'Submersible'),
    ],
  },
];

/** Entries written for the game rather than imported, so absent from the site's order in index.json. */
export const GAME_JOURNAL_ENTRIES = JOURNAL_SECTIONS
  .flatMap(section => section.entries)
  .filter(entry => entry.gameOnly)
  .map(entry => entry.id);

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
