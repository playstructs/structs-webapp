import {MenuPage} from "../../framework/MenuPage";
import {NavItemDTO} from "../../dtos/NavItemDTO";
import {StructStillBuilder} from "../../builders/StructStillBuilder";
import {PLAYER_TYPES} from "../../constants/PlayerTypes";
import {AMBITS} from "../../constants/Ambits";
import {RichText} from "../../util/RichText";
import {t} from "../../i18n/Copy";
import {MapDialogueInterrupted} from "../../framework/MapDialogue";

/**
 * The full-panel screens the Performance Review shows behind some lines
 * (prototype frames 10762:1179984, 10762:1177433, 10762:1177897, 10762:1178132,
 * 10762:1179432). Built like HRBotTalkingTemplate: a title-only nav, a screen,
 * and the menu's dialogue panel for the line.
 *
 * Those prototype frames are flattened images in Figma, so their spacing and
 * colours are measured from the pixels.
 */
export class BriefingTemplate {

  /**
   * The Alpha Base grid: three rows by four columns, filled column by column.
   * Column 1 is the CMD Ship, column 2 Planetary Structs, columns 3-4 Fleet Structs.
   */
  static ALPHA_BASE_COLUMNS = [
    ['Command Ship', null, null],
    ['Ore Extractor', 'Ore Refinery', 'Planetary Defense Cannon'],
    ['Battleship', 'Stealth Bomber', 'Tank'],
    ['Frigate', 'High Altitude Interceptor', 'Mobile Artillery'],
  ];

  /** Which columns each Alpha Base step fills, and which it highlights. The grid draws in on the first. */
  static ALPHA_BASE_STEPS = {
    'alpha-base-1': {filled: 1, highlighted: [0], drawsIn: true},
    'alpha-base-2': {filled: 2, highlighted: [1]},
    'alpha-base-3': {filled: 4, highlighted: [2, 3]},
  };

  /** Washes the Structs in the grid with teal, less so in the highlighted columns (main.css). */
  static TINTS_HTML = `
    <svg class="briefing-tints" aria-hidden="true" color-interpolation-filters="sRGB">
      <filter id="briefing-tint"><feColorMatrix values="0.68 0 0 0 0.05  0 0.68 0 0 0.31  0 0 0.68 0 0.25  0 0 0 1 0"/></filter>
      <filter id="briefing-tint-active"><feColorMatrix values="0.65 0 0 0 0.2  0 0.65 0 0 0.345  0 0 0.65 0 0.32  0 0 0 1 0"/></filter>
    </svg>
  `;

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    this.gameState = gameState;
    this.structStillBuilder = new StructStillBuilder(gameState);
  }

  /** @return {string} the planet's name, for {planet} */
  planetName() {
    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet?.name ?? '';
  }

  structStillHTML(typeName) {
    try {
      const structType = this.gameState.structTypes.getStructType(typeName);
      return this.structStillBuilder.build(structType).renderHTML();
    } catch (error) {
      return '';
    }
  }

  /**
   * @param {string} screenId
   * @return {{label: string, html: string}}
   */
  screen(screenId) {
    if (screenId === 'planet-scan') {
      const planet = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet;
      const ambits = planet?.getAmbits?.() ?? [AMBITS.SPACE, AMBITS.AIR, AMBITS.LAND, AMBITS.WATER];
      return {
        label: this.planetName(),
        html: `
          <div class="generic-space-background"></div>
          <div class="briefing-screen briefing-planet-scan">
            <div class="briefing-planet-art" aria-hidden="true">
              <img src="/img/briefing/planet-scan.png" alt="">
              <img src="/img/focus/focus-friendly.png" alt="">
            </div>
            <ul class="briefing-battlegrounds">
              ${ambits.map(ambit => {
                const name = ambit.toLowerCase();
                return `<li class="briefing-battleground"><i class="sui-icon sui-icon-${name}"></i><span class="sui-text-label">${RichText.escape(t(`briefing.battleground.${name}`))}</span></li>`;
              }).join('')}
            </ul>
          </div>
        `,
      };
    }

    if (screenId === 'planetary-beacon') {
      return {
        label: t('briefing.sn-corporation'),
        html: `
          <div class="briefing-screen briefing-beacon">
            <div class="briefing-beacon-art"><img src="/img/tiles/beacon/land.gif" alt=""></div>
            <div class="briefing-beacon-card">
              <div class="briefing-beacon-title sui-text-display">${RichText.escape(t('briefing.planetary-beacon.title'))}</div>
              <div class="briefing-beacon-text sui-text-paragraph">${RichText.escape(t('briefing.planetary-beacon.text'))}</div>
            </div>
          </div>
        `,
      };
    }

    const step = BriefingTemplate.ALPHA_BASE_STEPS[screenId];
    if (step) {
      const columns = BriefingTemplate.ALPHA_BASE_COLUMNS.map((column, index) => `
        <div class="briefing-grid-column ${step.highlighted.includes(index) ? 'sui-mod-active' : ''}">
          ${column.map(typeName => `
            <div class="briefing-grid-cell">${index < step.filled && typeName ? this.structStillHTML(typeName) : ''}</div>
          `).join('')}
        </div>
      `).join('');
      return {
        label: t('briefing.alpha-base'),
        html: `
          <div class="briefing-dark-background"></div>
          ${step.drawsIn ? '<div class="lottie-scan-lines-wrapper"><div id="lottie-scan-lines"></div></div>' : ''}
          ${BriefingTemplate.TINTS_HTML}
          <div class="briefing-screen briefing-alpha-base"><div class="briefing-grid">${columns}</div></div>
        `,
      };
    }

    return {label: '', html: ''};
  }

  /** The transition the signup orientation uses, for a screen that draws in. */
  static playScanLines() {
    const container = document.getElementById('lottie-scan-lines');
    if (!container || !window.lottie) {
      return;
    }
    window.lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: false,
      autoplay: true,
      path: '/lottie/transition-scan-lines/data.json'
    }).addEventListener('complete', () => container.classList.add('hidden'));
  }

  /**
   * Shows a screen with one line under it.
   *
   * @param {string} screenId
   * @param {string} lineHTML rendered line
   * @param {{indicatorHTML: string, onIndicatorMounted?: Function}} speaker
   * @return {Promise<void>} resolves on OK; rejects with MapDialogueInterrupted
   *   (COVERED) if the menu is closed or sent to another page first, so the
   *   caller shows the line again later instead of waiting for an OK that can't come
   */
  show(screenId, lineHTML, speaker) {
    const {label, html} = this.screen(screenId);

    MenuPage.setNavItems([new NavItemDTO('nav-item-briefing', RichText.escape(label))], 'nav-item-briefing');
    MenuPage.disableCloseBtn();
    MenuPage.setBodyContent(`<div class="full-screen-content-container briefing-container">${html}</div>`);
    MenuPage.useOpaqueBackground();
    if (BriefingTemplate.ALPHA_BASE_STEPS[screenId]?.drawsIn) {
      BriefingTemplate.playScanLines();
    }

    MenuPage.setDialogueIndicatorContent(speaker.indicatorHTML);
    speaker.onIndicatorMounted?.(document.getElementById(MenuPage.dialogueIndicatorContentId));
    MenuPage.setDialogueScreenContent(lineHTML);
    const shownHTML = BriefingTemplate.dialogueScreenHTML();
    MenuPage.disableDialogueBtnB();
    MenuPage.clearDialogueBtnBHandler();
    MenuPage.enableDialogueBtnA();
    MenuPage.showDialoguePanel();
    MenuPage.open();

    return new Promise((resolve, reject) => {
      let stopWatching = () => {};
      const handler = () => {
        MenuPage.dialogueBtnAHandler = () => {};
        stopWatching();
        resolve();
      };
      MenuPage.dialogueBtnAHandler = handler;
      stopWatching = BriefingTemplate.watchUntilGone(
        document.getElementById(MenuPage.pageLayoutId),
        document.getElementById(MenuPage.bodyId),
        () => {
          // Another page has the menu now: give back its close button, and take
          // our line and OK off the dialogue panel, which sits outside the body
          // and which most menu pages never clear.
          MenuPage.enableCloseBtn();
          const panel = BriefingTemplate.panelAfterInterruption(
            handler,
            shownHTML,
            MenuPage.dialogueBtnAHandler,
            BriefingTemplate.dialogueScreenHTML()
          );
          if (panel === BriefingTemplate.PANEL.HIDE) {
            MenuPage.hideAndClearDialoguePanel();
          } else if (panel === BriefingTemplate.PANEL.CLEAR_OK) {
            MenuPage.dialogueBtnAHandler = () => {};
          }
          reject(new MapDialogueInterrupted(MapDialogueInterrupted.COVERED));
        }
      );
    });
  }

  static PANEL = Object.freeze({
    /** Still the briefing's line and OK: hide the panel. */
    HIDE: 'hide',
    /** The next page wrote its own line but left our OK: drop just the OK. */
    CLEAR_OK: 'clear-ok',
    /** The next page took the panel: leave it alone. */
    LEAVE: 'leave',
  });

  /**
   * What to do with the dialogue panel once the briefing has been replaced.
   *
   * @param {Function} handler the briefing's OK handler
   * @param {?string} shownHTML the briefing's line as the panel held it
   * @param {Function} currentHandler the panel's OK handler now
   * @param {?string} currentHTML the panel's line now
   * @return {string} a PANEL value
   */
  static panelAfterInterruption(handler, shownHTML, currentHandler, currentHTML) {
    if (currentHandler !== handler) {
      return BriefingTemplate.PANEL.LEAVE;
    }
    return currentHTML === shownHTML ? BriefingTemplate.PANEL.HIDE : BriefingTemplate.PANEL.CLEAR_OK;
  }

  /** @return {?string} */
  static dialogueScreenHTML() {
    return document.getElementById(MenuPage.dialogueScreenContentId)?.innerHTML ?? null;
  }

  /**
   * Calls onGone once, when the menu is hidden or its body no longer holds the
   * briefing (the router showed another page).
   *
   * @param {?HTMLElement} layout the menu page layout
   * @param {?HTMLElement} body the menu page body
   * @param {function(): void} onGone
   * @param {?Function} [Observer] MutationObserver
   * @return {function(): void} stops watching
   */
  static watchUntilGone(layout, body, onGone, Observer = globalThis.MutationObserver) {
    if (!layout || !body || typeof Observer !== 'function') {
      return () => {};
    }
    const observer = new Observer(() => {
      if (layout.classList.contains('hidden') || !body.querySelector('.briefing-container')) {
        observer.disconnect();
        onGone();
      }
    });
    observer.observe(layout, {attributes: true, attributeFilter: ['class']});
    observer.observe(body, {childList: true});
    return () => observer.disconnect();
  }

  /** Puts the menu back as it was and returns to the map. */
  static close() {
    MenuPage.hideAndClearDialoguePanel();
    MenuPage.enableCloseBtn();
    MenuPage.close();
  }
}
