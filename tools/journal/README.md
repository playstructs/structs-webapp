# Journal content

The in-game Journal (Codex and How to Play) reads its content from
`src/public/data/journal/<locale>/`:

- `index.json`: entry titles, plus the sections and order found on the site.
- `<id>.json`: one entry, as `{id, title, blocks}`. Block types: `p` (text),
  `icon-row` (`icon`, `width`, `text`, and `side: "right"` for an image the site
  floats right), `image` (`src`, `width`, `align: "center"`), `spacer` (one
  blank line, as the site puts between sections), and `data`
  (`rows: [[label, value], …]`, shown in the DATA box of struct entries).

Text uses the markup in `src/js/util/RichText.js`, coloured as on the site:
`**text**` is the site's bold (`--text-warning`), `[[text]]` its italic, used
for weapon and ability names (`--text-accent`); `\n` is a line break. Images
live in `src/public/img/journal/`.

Structure and unlock rules are not here: they are in
`src/js/journal/JournalManifest.js`. `npm test` checks that every manifest entry
has a file and a title, and that the sections match the imported order.

## Importing from playstructs.com

`import-codex.cjs` was used once to copy the public Codex into these files:

```bash
node tools/journal/import-codex.cjs --dry-run
node tools/journal/import-codex.cjs
```

Since then the JSON files are the source of truth. Re-running overwrites every
imported entry and image, so review the diff before committing.

Entries the site lacks, such as the Codex entries for most Struct Variants, were
written for the game from the lore on the Structs Design System's struct pages
in Figma. They are marked `gameOnly` in the manifest; the importer leaves their
files and titles alone, and they are left out of the site order in `index.json`.

## Adding or changing an entry

1. Add or edit `src/public/data/journal/en/<id>.json` and its title in `index.json`.
2. Add it to `JournalManifest.js` with `unlock: 'start'` or `'locked'`
   (and `structType` if its struct's first build should unlock it).
3. `cd src && npm test`.

A new language is a sibling folder (for example `fr/`) with the same files;
missing files fall back to English.
