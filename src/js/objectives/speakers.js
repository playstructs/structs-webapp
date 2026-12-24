/**
 * Who says a dialogue line: the 40x40 indicator beside it and the panel theme
 * (plan 3.6). Portraits are 64x64 art framed in the 40x40 indicator the way the
 * HR Bot's is.
 */

const HR_BOT_LOTTIE = '/lottie/hr-bot/data.json';

/**
 * @param {string} src a 64x64 portrait
 * @return {string}
 */
function portraitHTML(src) {
  return `<div class="tutorial-dialogue-portrait map-dialogue-portrait"><img src="${src}" alt=""></div>`;
}

/**
 * @param {HTMLElement} container
 */
function startHrBot(container) {
  const holder = container?.querySelector('.map-dialogue-hrbot');
  if (holder && globalThis.window?.lottie) {
    window.lottie.loadAnimation({container: holder, renderer: 'svg', loop: true, autoplay: true, path: HR_BOT_LOTTIE});
  }
}

export const SPEAKER_PRESENTATION = {
  sncorp: {
    indicatorHTML: '<div class="map-dialogue-hrbot tutorial-dialogue-portrait"></div>',
    onIndicatorMounted: startHrBot,
    theme: 'neutral',
  },
  notice: {
    indicatorHTML: '<i class="sui-icon-md icon-alert sui-text-warning"></i>',
    theme: 'neutral',
  },
  hint: {
    indicatorHTML: '<i class="sui-icon-md icon-info sui-text-secondary"></i>',
    theme: 'neutral',
  },
  journal: {
    indicatorHTML: '<i class="sui-icon-md icon-alert sui-text-primary"></i>',
    theme: 'neutral',
  },
  arrival: {
    indicatorHTML: '<i class="sui-icon-md icon-planet sui-text-secondary"></i>',
    theme: 'neutral',
  },
  relay: {
    indicatorHTML: '<i class="sui-icon-md icon-outgoing sui-text-secondary"></i>',
    theme: 'neutral',
  },
  pirate: {
    indicatorHTML: portraitHTML('/img/portraits/pirate.gif'),
    theme: 'enemy',
  },
  shadowy: {
    indicatorHTML: portraitHTML('/img/portraits/shadowy-figure.png'),
    theme: 'neutral',
  },
};

/**
 * @param {string} speaker
 * @return {{indicatorHTML: string, onIndicatorMounted?: Function, theme: string}}
 */
export function presentationFor(speaker) {
  return SPEAKER_PRESENTATION[speaker] ?? SPEAKER_PRESENTATION.notice;
}
