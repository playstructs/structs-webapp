/**
 * Small helpers so the definition files read like the brief.
 *
 * A dialogue step: {speaker, textKey, position, pointAt, screen, autoAdvanceMs, once}
 * (see docs/performance-review-plan.md 3.2). A requirement: {kind, ...params} (3.3).
 */

export const SPEAKERS = {
  SNCORP: 'sncorp',
  NOTICE: 'notice',
  HINT: 'hint',
  JOURNAL: 'journal',
  ARRIVAL: 'arrival',
  RELAY: 'relay',
  PIRATE: 'pirate',
  SHADOWY: 'shadowy',
};

export const POINT_AT = {
  OBJECTIVES_BUTTON: 'objectives-button',
  PORTRAIT: 'portrait',
};

export const POSITIONS = {
  TOP: 'top',
  BOTTOM: 'bottom',
};

/**
 * @param {string} speaker
 * @param {string} textKey
 * @param {object} [options] position, pointAt, screen, autoAdvanceMs, once
 */
export function step(speaker, textKey, options = {}) {
  return {
    speaker,
    textKey,
    position: options.position ?? POSITIONS.BOTTOM,
    pointAt: options.pointAt ?? null,
    screen: options.screen ?? null,
    autoAdvanceMs: options.autoAdvanceMs ?? null,
    once: options.once ?? null,
  };
}

/** Requirements and completions. */
export const needs = {
  objectiveCompleted: id => ({kind: 'objective-completed', id}),
  objectiveAcquired: id => ({kind: 'objective-acquired', id}),
  triggerSeen: trigger => ({kind: 'trigger-seen', trigger}),
  history: fact => ({kind: 'history', fact}),
  stepDone: (category, step) => ({kind: 'step-done', category, step}),
  stepReady: (category, step) => ({kind: 'step-ready', category, step}),
  runUnderway: category => ({kind: 'run-underway', category}),
  haveStructs: (structType, count = 1) => ({kind: 'have-structs', structType, count}),
  haveStructsMatching: (predicate, count = 1) => ({kind: 'have-structs-matching', predicate, count}),
  cmdShipDefended: () => ({kind: 'cmd-ship-defended'}),
  cmdShipMoved: () => ({kind: 'cmd-ship-moved'}),
  commandShipAlive: () => ({kind: 'command-ship-alive'}),
  planetDepleted: () => ({kind: 'planet-depleted'}),
  planetChanged: () => ({kind: 'planet-changed'}),
  signalSeen: (signal, where) => ({kind: 'signal-seen', signal, where}),
};

/** Rewards. */
export const reward = {
  journal: entry => ({kind: 'journal', entry}),
  feature: feature => ({kind: 'feature', feature}),
};

/**
 * @param {string} id
 * @param {string} speaker
 * @param {number} count number of acquisition lines (keys <id>.acq.1..count)
 * @param {object} [overrides] per-line options by 1-based index, or speaker per line
 * @return {object[]}
 */
export function lines(id, kind, count, speakers, overrides = {}) {
  const result = [];
  for (let n = 1; n <= count; n++) {
    const speaker = Array.isArray(speakers) ? speakers[n - 1] : speakers;
    result.push(step(speaker, `${id}.${kind}.${n}`, overrides[n] ?? {}));
  }
  return result;
}
