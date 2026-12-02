#!/usr/bin/env node
/**
 * One-off import of the public Codex (https://playstructs.com/codex and
 * /codex-lore) into the game's Journal content files.
 *
 * Writes, relative to the repository root:
 *   src/public/data/journal/en/<id>.json    one file per entry
 *   src/public/data/journal/en/index.json   id => title, in site order, with sections
 *   src/public/img/journal/<name>           every image an entry uses
 *
 * Ids are howto.<slug> for /how-to-play/<slug> and codex.<slug> for
 * /lore-entries/<slug>. After the import the JSON files are the source of truth:
 * edit them, not the site. Re-running overwrites them, so review the diff.
 *
 * Usage: node tools/journal/import-codex.cjs [--dry-run]
 * Needs Node 22+ (global fetch). No dependencies.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SITE = 'https://playstructs.com';
const LISTS = [
  {list: 'howto', path: '/codex', entryPrefix: '/how-to-play/', idPrefix: 'howto.'},
  {list: 'codex', path: '/codex-lore', entryPrefix: '/lore-entries/', idPrefix: 'codex.'},
];
const ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'src/public/data/journal/en');
const IMAGE_DIR = path.join(ROOT, 'src/public/img/journal');
const IMAGE_URL_PREFIX = '/img/journal/';
const DRY_RUN = process.argv.includes('--dry-run');

const ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'"};

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (match, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z0-9#]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

/**
 * Rich-text HTML of one paragraph to Journal markup: <strong> becomes **…**
 * (the site's warning colour), <em> becomes [[…]] (its accent colour, used for
 * weapon and ability names), <br> a newline.
 */
function paragraphText(html) {
  const text = decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(strong|b)>/gi, '**')
      .replace(/<(em|i)>/gi, '[[')
      .replace(/<\/(em|i)>/gi, ']]')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u200d/g, '')
    .replace(/\*\*(\s*)\*\*/g, '$1')
    .replace(/\[\[(\s*)\]\]/g, '$1')
    // The site's spans sometimes include the space or line break after them.
    .replace(/\*\*(\s*)([^*]*?\S)(\s*)\*\*/g, '$1**$2**$3')
    .replace(/\[\[(\s*)([^\]]*?\S)(\s*)\]\]/g, '$1[[$2]]$3')
    // Markup is read line by line, so a span never crosses a line break.
    .replace(/\[\[([^\]]*)\]\]/g, (match, inner) => `[[${inner.split('\n').join(']]\n[[')}]]`)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text;
}

/** The site spaces sections with a paragraph holding only a zero-width joiner: one blank line. */
function isSpacer(html) {
  const text = decodeEntities(html.replace(/<[^>]+>/g, ''));
  return text.includes('\u200d') && text.replace(/[\u200d\s]/g, '') === '';
}

async function fetchText(url) {
  const response = await fetch(url, {headers: {'User-Agent': 'structs-journal-import'}});
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status}`);
  }
  return response.text();
}

/** Sections and entry links of one index page, in page order. */
function parseIndex(html, {entryPrefix}) {
  const sections = [];
  const pattern = new RegExp(`class="category-label">([^<]+)<|href="(${entryPrefix.replace(/\//g, '\\/')}[a-z0-9-]+)"`, 'g');
  for (const match of html.matchAll(pattern)) {
    if (match[1]) {
      sections.push({title: decodeEntities(match[1]).trim(), slugs: []});
    } else if (sections.length > 0) {
      const slug = match[2].slice(entryPrefix.length);
      if (!sections.at(-1).slugs.includes(slug)) {
        sections.at(-1).slugs.push(slug);
      }
    }
  }
  return sections;
}

/** Title and content blocks of one entry page. */
function parseEntry(html) {
  const title = decodeEntities((html.match(/class="codex-title">([^<]*)</) || [])[1] || '').trim();
  const richStart = html.indexOf('codex-rich-text w-richtext');
  if (!title || richStart === -1) {
    throw new Error('entry page has no title or rich text');
  }
  const body = html.slice(html.indexOf('>', richStart) + 1);
  const end = body.search(/<\/div><\/div><\/div><\/div>/);
  const rich = end === -1 ? body : body.slice(0, end);

  // Figures stay raw here; finishBlocks() decides icon row or image once the
  // image's size is known.
  const blocks = [];
  for (const match of rich.matchAll(/<figure([^>]*)>.*?<img[^>]*src="([^"]+)"[^>]*>.*?<\/figure>|<p>(.*?)<\/p>/gs)) {
    if (match[2]) {
      const maxWidth = (match[1].match(/max-width:\s*([0-9]+)px/) || [])[1];
      const align = (match[1].match(/w-richtext-align-(floatleft|floatright|center)/) || [])[1] ?? null;
      blocks.push({type: 'figure', src: match[2], align, maxWidth: maxWidth ? Number(maxWidth) : null});
      continue;
    }
    if (isSpacer(match[3])) {
      blocks.push({type: 'spacer'});
      continue;
    }
    const text = paragraphText(match[3]);
    if (text) {
      blocks.push({type: 'p', text});
    }
  }
  // Spacing only between content: none at the start or end of an entry.
  while (blocks[0]?.type === 'spacer') {
    blocks.shift();
  }
  while (blocks.at(-1)?.type === 'spacer') {
    blocks.pop();
  }
  return {title, blocks};
}

/** Pixel size of a PNG from its IHDR header. */
function pngSize(buffer) {
  if (!buffer || buffer.length < 24 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
    return null;
  }
  return {width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20)};
}

/**
 * A floated figure and the paragraph after it become a row, the image on the
 * side the site floats it (`side: 'right'` for a right float), at the width the
 * site shows it: its max-width, else its own width (several assets are drawn at
 * twice that size). Anything else is a standalone image, centred when the site
 * centres it.
 *
 * The site's blank-line paragraphs right after a float sit beside the floated
 * image, so they add no height there; they are dropped rather than stacked under
 * the row.
 */
function finishBlocks(raw, sizeOf) {
  const blocks = [];
  for (let i = 0; i < raw.length; i++) {
    const block = raw[i];
    if (block.type !== 'figure') {
      blocks.push(block);
      continue;
    }
    const size = sizeOf(block.src);
    const width = block.maxWidth ?? size?.width ?? 0;
    const next = raw[i + 1];
    if ((block.align === 'floatleft' || block.align === 'floatright') && next?.type === 'p') {
      blocks.push({
        type: 'icon-row',
        icon: block.src,
        width,
        ...(block.align === 'floatright' ? {side: 'right'} : {}),
        text: next.text,
      });
      i++;
      while (raw[i + 1]?.type === 'spacer') {
        i++;
      }
    } else {
      blocks.push({type: 'image', src: block.src, width, alt: '', ...(block.align === 'center' ? {align: 'center'} : {})});
    }
  }
  return blocks;
}

/** CDN file name without Webflow's hash prefix: ".../69ab39d4..._Alpha%20Ore.png" -> "alpha-ore.png". */
function imageName(url) {
  const file = decodeURIComponent(url.split('/').pop().split('?')[0]);
  return file.replace(/^[0-9a-f]{24}_/, '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9.-]/g, '');
}

async function main() {
  const index = {lists: {}, titles: {}};
  const entries = [];
  const images = new Map();

  for (const list of LISTS) {
    const sections = parseIndex(await fetchText(SITE + list.path), list);
    index.lists[list.list] = sections.map(section => ({
      title: section.title,
      ids: section.slugs.map(slug => list.idPrefix + slug),
    }));
    for (const section of sections) {
      for (const slug of section.slugs) {
        entries.push({id: list.idPrefix + slug, url: SITE + list.entryPrefix + slug});
      }
    }
  }

  const downloads = new Map();
  for (const entry of entries) {
    const {title, blocks: raw} = parseEntry(await fetchText(entry.url));
    for (const block of raw) {
      if (block.type === 'figure' && !downloads.has(block.src)) {
        const response = await fetch(block.src);
        if (!response.ok) {
          throw new Error(`${block.src}: HTTP ${response.status}`);
        }
        downloads.set(block.src, Buffer.from(await response.arrayBuffer()));
      }
    }
    const blocks = finishBlocks(raw, src => pngSize(downloads.get(src)));
    for (const block of blocks) {
      for (const key of ['icon', 'src']) {
        if (block[key]) {
          const remote = block[key];
          let name = images.get(remote) ?? imageName(remote);
          if ([...images.entries()].some(([url, other]) => other === name && url !== remote)) {
            name = name.replace(/(\.[a-z0-9]+)$/, `-${images.size}$1`);
          }
          images.set(remote, name);
          block[key] = IMAGE_URL_PREFIX + name;
        }
      }
    }
    entry.title = title;
    entry.blocks = blocks;
    index.titles[entry.id] = title;
    console.log(`${entry.id}: ${title} (${blocks.length} blocks)`);
  }

  if (DRY_RUN) {
    console.log(`\n${entries.length} entries, ${images.size} images (dry run, nothing written)`);
    return;
  }

  fs.mkdirSync(DATA_DIR, {recursive: true});
  fs.mkdirSync(IMAGE_DIR, {recursive: true});
  for (const entry of entries) {
    const file = {id: entry.id, title: entry.title, blocks: entry.blocks};
    fs.writeFileSync(path.join(DATA_DIR, `${entry.id}.json`), JSON.stringify(file, null, 2) + '\n');
  }
  // Entries written for the game (not on the site) keep their titles across re-imports.
  const indexFile = path.join(DATA_DIR, 'index.json');
  if (fs.existsSync(indexFile)) {
    const previous = JSON.parse(fs.readFileSync(indexFile, 'utf8')).titles ?? {};
    for (const [id, title] of Object.entries(previous)) {
      index.titles[id] ??= title;
    }
  }
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');

  for (const [url, name] of images) {
    fs.writeFileSync(path.join(IMAGE_DIR, name), downloads.get(url));
  }

  console.log(`\nWrote ${entries.length} entries and ${images.size} images.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
