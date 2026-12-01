/**
 * Sanitises and merges a player's Performance Review state document.
 *
 * Mirrors src/Util/ObjectiveStateMerger.php rule for rule; both run the
 * fixtures in tests/fixtures/objective-merge-cases.json, so a document merges
 * the same way in the browser and on the server.
 *
 * The document only grows: every timestamp keeps its earliest value, so merging
 * device writes in any order gives the same result.
 *   v  schema version (max)
 *   e  reset epoch: the document with the higher epoch replaces the other
 *   o  objective id => {a, c, d: timestamps; x: context, kept whole}
 *   j  journal entry id => {u, r: timestamps}
 *   f  feature id => timestamp
 *   s  sequence/trigger/fact/dialogue id => timestamp
 * Unknown keys are kept for forward compatibility.
 */

export const MAX_BYTES = 32768;
export const MIN_TIMESTAMP = 1700000000000;
export const MAX_CLOCK_AHEAD_MS = 86400000;

const ID_PATTERN = /^[a-z0-9][a-z0-9.-]{0,95}$/;
const CONTEXT_KEY_PATTERN = /^[A-Za-z0-9_]{1,32}$/;
const MAX_CONTEXT_VALUES = 8;
const MAX_STRING_LENGTH = 64;
const MAX_UNKNOWN_DEPTH = 4;

const OBJECTIVE_TIMESTAMPS = ['a', 'c', 'd'];
const JOURNAL_TIMESTAMPS = ['u', 'r'];
const TIMESTAMP_SECTIONS = ['f', 's'];

/** @return {object} */
export function emptyDocument() {
  return {v: 1, e: 0};
}

/**
 * Returns a valid document built from whatever was given, dropping anything
 * malformed instead of rejecting the whole document.
 *
 * @param {*} document
 * @param {number} nowMs
 * @return {object}
 */
export function sanitize(document, nowMs) {
  const clean = emptyDocument();
  if (!isMap(document)) {
    return clean;
  }

  if (isNonNegativeInt(document.v) && document.v >= 1) {
    clean.v = document.v;
  }
  if (isNonNegativeInt(document.e)) {
    clean.e = document.e;
  }

  for (const [key, value] of Object.entries(document)) {
    if (key === 'v' || key === 'e') {
      continue;
    }

    let section;
    if (key === 'o') {
      section = sanitizeEntries(value, nowMs, OBJECTIVE_TIMESTAMPS, true);
    } else if (key === 'j') {
      section = sanitizeEntries(value, nowMs, JOURNAL_TIMESTAMPS, false);
    } else if (TIMESTAMP_SECTIONS.includes(key)) {
      section = sanitizeTimestampMap(value, nowMs);
    } else {
      section = sanitizeUnknown(value, 1);
    }

    if (section !== null && CONTEXT_KEY_PATTERN.test(key)) {
      clean[key] = section;
    }
  }

  return clean;
}

/**
 * Merges two sanitised documents. Commutative, associative and idempotent.
 *
 * @param {object} a
 * @param {object} b
 * @return {object}
 */
export function merge(a, b) {
  const epochA = a.e ?? 0;
  const epochB = b.e ?? 0;
  if (epochA !== epochB) {
    return epochA > epochB ? a : b;
  }

  const merged = mergeMaps(a, b);
  merged.v = Math.max(a.v ?? 1, b.v ?? 1);
  merged.e = epochA;

  if (a.o !== undefined && b.o !== undefined && isMap(merged.o)) {
    for (const id of Object.keys(merged.o)) {
      merged.o[id] = mergeObjectiveContext(a.o[id], b.o[id], merged.o[id]);
    }
  }

  return merged;
}

/**
 * JSON with sorted keys, so equal documents encode identically.
 *
 * @param {*} value
 * @return {string}
 */
export function encode(value) {
  return JSON.stringify(canonical(value));
}

function canonical(value) {
  if (!isMap(value)) {
    return value;
  }
  const sorted = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = canonical(value[key]);
  }
  return sorted;
}

/**
 * Context is kept whole, never mixed key by key. When two devices captured
 * different context, the one with the smaller canonical JSON wins.
 */
function mergeObjectiveContext(entryA, entryB, merged) {
  const contextA = entryA?.x;
  const contextB = entryB?.x;
  if (contextA === undefined || contextB === undefined || !isMap(merged)) {
    return merged;
  }
  return {...merged, x: encode(contextA) <= encode(contextB) ? contextA : contextB};
}

function mergeMaps(a, b) {
  const merged = {...a};
  for (const [key, valueB] of Object.entries(b)) {
    merged[key] = Object.prototype.hasOwnProperty.call(a, key)
      ? mergeValues(a[key], valueB)
      : valueB;
  }
  return merged;
}

function mergeValues(a, b) {
  if (Number.isSafeInteger(a) && Number.isSafeInteger(b)) {
    return Math.min(a, b);
  }
  if (isMap(a) && isMap(b)) {
    return mergeMaps(a, b);
  }
  return encode(a) <= encode(b) ? a : b;
}

function sanitizeEntries(section, nowMs, timestampFields, allowContext) {
  if (!isMap(section)) {
    return null;
  }

  const clean = {};
  for (const [id, entry] of Object.entries(section)) {
    if (!ID_PATTERN.test(id) || !isMap(entry)) {
      continue;
    }

    const cleanEntry = {};
    for (const [field, value] of Object.entries(entry)) {
      if (timestampFields.includes(field)) {
        const timestamp = sanitizeTimestamp(value, nowMs);
        if (timestamp !== null) {
          cleanEntry[field] = timestamp;
        }
      } else if (field === 'x' && allowContext) {
        const context = sanitizeContext(value);
        if (context !== null) {
          cleanEntry.x = context;
        }
      } else if (CONTEXT_KEY_PATTERN.test(field)) {
        const unknown = sanitizeUnknown(value, 3);
        if (unknown !== null) {
          cleanEntry[field] = unknown;
        }
      }
    }

    if (Object.keys(cleanEntry).length > 0) {
      clean[id] = cleanEntry;
    }
  }

  return clean;
}

function sanitizeTimestampMap(section, nowMs) {
  if (!isMap(section)) {
    return null;
  }

  const clean = {};
  for (const [id, value] of Object.entries(section)) {
    if (!ID_PATTERN.test(id)) {
      continue;
    }
    const timestamp = sanitizeTimestamp(value, nowMs);
    if (timestamp !== null) {
      clean[id] = timestamp;
    }
  }
  return clean;
}

function sanitizeTimestamp(value, nowMs) {
  if (!Number.isSafeInteger(value) || value < MIN_TIMESTAMP) {
    return null;
  }
  return value > nowMs + MAX_CLOCK_AHEAD_MS ? nowMs : value;
}

function sanitizeContext(context) {
  if (!isMap(context) || Object.keys(context).length > MAX_CONTEXT_VALUES) {
    return null;
  }

  const clean = {};
  for (const [key, value] of Object.entries(context)) {
    if (!CONTEXT_KEY_PATTERN.test(key)) {
      continue;
    }
    if (typeof value === 'string') {
      if ([...value].length <= MAX_STRING_LENGTH) {
        clean[key] = value;
      }
    } else if (Number.isSafeInteger(value) || typeof value === 'boolean' || value === null) {
      clean[key] = value;
    }
  }

  return Object.keys(clean).length === 0 ? null : clean;
}

/**
 * Values under keys this version does not know: integers, short strings,
 * booleans and maps of those.
 */
function sanitizeUnknown(value, depth) {
  if (Number.isSafeInteger(value) || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return [...value].length <= MAX_STRING_LENGTH ? value : null;
  }
  if (!isMap(value) || depth > MAX_UNKNOWN_DEPTH) {
    return null;
  }

  const clean = {};
  for (const [key, child] of Object.entries(value)) {
    if (!ID_PATTERN.test(key)) {
      continue;
    }
    const cleanChild = sanitizeUnknown(child, depth + 1);
    if (cleanChild !== null) {
      clean[key] = cleanChild;
    }
  }
  return clean;
}

function isMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}
