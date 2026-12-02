/**
 * Who says a dialogue line: the 40x40 indicator beside it and the panel theme
 * (plan 3.6). Pirate and Shadowy Figure use stand-ins until their portraits exist
 * (plan TODO-3); swapping one in is a change to its row here.
 */

const HR_BOT_LOTTIE = '/lottie/hr-bot/data.json';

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
    indicatorHTML: '<i class="sui-icon-md icon-info sui-text-neutral-primary"></i>',
    theme: 'neutral',
  },
  journal: {
    indicatorHTML: '<i class="sui-icon-md icon-info sui-text-primary"></i>',
    theme: 'neutral',
  },
  arrival: {
    indicatorHTML: '<i class="sui-icon-md icon-planet sui-text-primary"></i>',
    theme: 'neutral',
  },
  relay: {
    indicatorHTML: '<i class="sui-icon-md icon-outgoing sui-text-primary"></i>',
    theme: 'neutral',
  },
  pirate: {
    indicatorHTML: '<i class="sui-icon-md icon-incoming sui-text-destructive"></i>',
    theme: 'enemy',
  },
  shadowy: {
    indicatorHTML: '<img class="map-dialogue-silhouette" src="/img/hrbot-silhouette.png" alt="">',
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
