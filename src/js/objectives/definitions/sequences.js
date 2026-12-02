import {POINT_AT, POSITIONS, SPEAKERS, step} from "./builders";

const {SNCORP, NOTICE, JOURNAL, RELAY} = SPEAKERS;
const ARRIVAL_SPEAKER = SPEAKERS.ARRIVAL;

/** After the tutorial's FTL jump (plan 4.1): first boot after completing the tutorial only. */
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

/** For players whose review was pre-filled from their history (copy: TODO-1). */
export const VETERAN_INTRO = [
  step(SNCORP, 'seq.veteran-intro.1'),
  step(NOTICE, 'seq.veteran-intro.2', {pointAt: POINT_AT.OBJECTIVES_BUTTON}),
];

/** Appended to the first objective's completion, as in the prototype; plays once. */
export const JOURNAL_INTRO = [
  step(JOURNAL, 'seq.journal-intro.1', {once: 'journal-intro'}),
  step(JOURNAL, 'seq.journal-intro.2', {position: POSITIONS.TOP, pointAt: POINT_AT.PORTRAIT, once: 'journal-intro-portrait'}),
];
