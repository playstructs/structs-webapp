import {NotificationDialogue} from "./NotificationDialogue";
import {EVENTS} from "../constants/Events";
import {Ticker} from "./Ticker";

export const MAP_DIALOGUE_POSITIONS = {
  TOP: 'top',
  BOTTOM: 'bottom',
};

/** Rejection reason when a line is withdrawn before the player answers it. */
export class MapDialogueInterrupted extends Error {

  /** Another dialogue took the panel. */
  static DIALOGUE = 'dialogue';

  /** The menu or loading screen now covers the map, or the HUD was hidden. */
  static COVERED = 'covered';

  /**
   * @param {string} [reason] DIALOGUE or COVERED
   */
  constructor(reason = MapDialogueInterrupted.DIALOGUE) {
    super(reason === MapDialogueInterrupted.COVERED
      ? 'Map dialogue withdrawn because the map was covered'
      : 'Map dialogue interrupted by another dialogue');
    this.name = 'MapDialogueInterrupted';
    this.reason = reason;
  }
}

/**
 * Lines of dialogue shown over the map in the notification dialogue panel,
 * keeping the rest of the HUD in view: at the bottom it covers only the action
 * bars, at the top only the status bars. Used by the Performance Review.
 *
 * Raid and Sector Blitz dialogues open the same panel without asking; when they
 * do, the line being shown here is withdrawn and its promise rejects with
 * MapDialogueInterrupted so the caller can show it again later. The same
 * happens when the menu or loading screen covers the map, so a line meant for
 * the map is never left on top of a menu.
 *
 * The tutorial keeps its own TutorialDialogue; this class carries none of its
 * behaviour (portrait menu, tutorial styling).
 */
export class MapDialogue {

  static PANEL_CLASS = 'map-dialogue';

  static current = null;

  static initialized = false;

  /** Listens for other dialogues taking the panel and for the map being covered. Call once at startup. */
  static init() {
    if (MapDialogue.initialized) {
      return;
    }
    MapDialogue.initialized = true;
    window.addEventListener(EVENTS.NOTIFICATION_DIALOGUE_SHOWN, () => MapDialogue.interrupt());
    window.addEventListener(EVENTS.MAP_COVERAGE_CHANGED, () => MapDialogue.withdrawIfCovered());
  }

  /** @return {boolean} */
  static isOpen() {
    return MapDialogue.current !== null;
  }

  /**
   * Shows one line.
   *
   * @param {string} html the line, already rendered (RichText)
   * @param {object} [options]
   * @param {string} [options.position] MAP_DIALOGUE_POSITIONS value
   * @param {string} [options.indicatorHTML] the 40x40 portrait or icon
   * @param {function(HTMLElement): void} [options.onIndicatorMounted] e.g. to start a lottie
   * @param {string} [options.theme] 'neutral' or 'enemy'
   * @param {boolean} [options.okButton] false for a line that advances by itself
   * @return {Promise<void>} resolves on OK (never, without an OK button, until hide());
   *   rejects with MapDialogueInterrupted if another dialogue takes the panel
   */
  static show(html, {
    position = MAP_DIALOGUE_POSITIONS.BOTTOM,
    indicatorHTML = '',
    onIndicatorMounted = null,
    theme = 'neutral',
    okButton = true,
  } = {}) {
    MapDialogue.settle(null);

    const panel = document.getElementById(NotificationDialogue.dialoguePanelId);
    const btnA = document.getElementById(NotificationDialogue.dialogueBtnAId);
    const isTop = position === MAP_DIALOGUE_POSITIONS.TOP;

    if (theme === 'enemy') {
      NotificationDialogue.setDialogueScreenThemeToEnemy();
    } else {
      NotificationDialogue.setDialogueScreenThemeToNeutral();
    }
    NotificationDialogue.setDialogueIndicatorContent(indicatorHTML);
    if (onIndicatorMounted) {
      onIndicatorMounted(document.getElementById(NotificationDialogue.dialogueIndicatorContentId));
    }
    NotificationDialogue.setDialogueScreenContent(html);

    panel.classList.add(MapDialogue.PANEL_CLASS);
    panel.classList.toggle('mod-top', isTop);
    document.body.classList.toggle('map-dialogue-top', isTop);
    document.body.classList.toggle('map-dialogue-bottom', !isTop);
    btnA.classList.toggle('hidden', !okButton);
    panel.classList.remove('hidden');

    // The executor runs now, so the line is current before Ticker.refresh()
    // announces the coverage change: a menu already covering the map withdraws it.
    const shown = new Promise((resolve, reject) => {
      const handler = okButton ? () => MapDialogue.settle(null) : () => {};
      MapDialogue.current = {resolve, reject, handler};
      NotificationDialogue.dialogueBtnAHandler = handler;
    });
    Ticker.refresh();
    return shown;
  }

  /** Hides the panel and resolves the line being shown, if any. */
  static hide() {
    MapDialogue.settle(null);
    MapDialogue.clearPanel();
    Ticker.refresh();
  }

  /** Withdraws the line being shown because another dialogue took the panel. */
  static interrupt() {
    if (!MapDialogue.isOpen()) {
      return;
    }
    MapDialogue.settle(new MapDialogueInterrupted());
    // The other dialogue now owns the panel's content; only undo our layout.
    MapDialogue.clearLayout();
  }

  /** Takes the line down while the menu or loading screen covers the map; the caller shows it again later. */
  static withdrawIfCovered() {
    if (!MapDialogue.isOpen() || !Ticker.isMapCoveredByScreen(document)) {
      return;
    }
    MapDialogue.settle(new MapDialogueInterrupted(MapDialogueInterrupted.COVERED));
    // Still this class's line in the panel, so it goes with it.
    MapDialogue.clearPanel();
  }

  static settle(error) {
    const current = MapDialogue.current;
    if (!current) {
      return;
    }
    MapDialogue.current = null;
    // Only our own: when a raid or Sector Blitz dialogue interrupts, it has
    // already set its OK handler, and clearing it would leave that dialogue stuck.
    if (NotificationDialogue.dialogueBtnAHandler === current.handler) {
      NotificationDialogue.clearDialogueBtnAHandler();
    }
    if (error) {
      current.reject(error);
    } else {
      current.resolve();
    }
  }

  static clearPanel() {
    const panel = document.getElementById(NotificationDialogue.dialoguePanelId);
    panel.classList.add('hidden');
    document.getElementById(NotificationDialogue.dialogueBtnAId).classList.remove('hidden');
    NotificationDialogue.clearDialogueScreen();
    NotificationDialogue.setDialogueIndicatorContent('');
    NotificationDialogue.setDialogueScreenThemeToNeutral();
    MapDialogue.clearLayout();
  }

  static clearLayout() {
    const panel = document.getElementById(NotificationDialogue.dialoguePanelId);
    panel.classList.remove(MapDialogue.PANEL_CLASS, 'mod-top');
    document.body.classList.remove('map-dialogue-top', 'map-dialogue-bottom');
    document.getElementById(NotificationDialogue.dialogueBtnAId).classList.remove('hidden');
  }
}
