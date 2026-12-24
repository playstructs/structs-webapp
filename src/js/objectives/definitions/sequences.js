import {POINT_AT, POSITIONS, SPEAKERS, step} from "./builders";

const {SNCORP, NOTICE, HINT, JOURNAL, RELAY} = SPEAKERS;
const ARRIVAL_SPEAKER = SPEAKERS.ARRIVAL;

/** Arriving at the first planet (plan 4.1): once for every new player, before the intro, tutorial or not. */
export const ARRIVAL = [
  step(ARRIVAL_SPEAKER, 'seq.arrival.1'),
  step(RELAY, 'seq.arrival.2', {autoAdvanceMs: 1500}),
  step(NOTICE, 'seq.arrival.3'),
  step(SNCORP, 'seq.arrival.4', {screen: 'planet-scan'}),
  step(SNCORP, 'seq.arrival.5', {screen: 'alpha-base-1'}),
  step(SNCORP, 'seq.arrival.6', {screen: 'alpha-base-2'}),
  step(SNCORP, 'seq.arrival.7', {screen: 'alpha-base-3'}),
];

/** The Performance Review notice, once for every player. */
export const INTRO = [
  step(SNCORP, 'seq.intro.1'),
  step(SNCORP, 'seq.intro.2'),
];

/**
 * Where the Objectives Menu is: the last line of the first objective; plays once.
 * The once-keys here and in JOURNAL_INTRO replaced ones that catch-up used to mark
 * seen for veterans, which can never be unmarked (timestamps keep their earliest value).
 */
export const OBJECTIVES_MENU_HINT = step(HINT, 'alpha.deploy-extractor.acq.4', {pointAt: POINT_AT.OBJECTIVES_BUTTON, once: 'hint.objectives-menu'});

/** Appended to the first objective's completion, as in the prototype; plays once. */
export const JOURNAL_INTRO = [
  step(JOURNAL, 'seq.journal-intro.1', {once: 'hint.journal'}),
  step(JOURNAL, 'seq.journal-intro.2', {position: POSITIONS.TOP, pointAt: POINT_AT.PORTRAIT, once: 'hint.journal-portrait'}),
];
