import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";

const TITLE_TEXT = '8 Hours Later...';

/** The blank screen before the first character appears. */
const TYPE_START_MS = 1000;

/** Delay between typed characters (the design types all 16 in about a second). */
const TYPE_CHAR_MS = 59;

/** How long the title card stays up, from when it opens, before the orientation carries on. */
const EIGHT_HOURS_LATER_MS = 4000;

/**
 * A full-screen title card that stands in for the video presentation.
 * The title types out one character at a time, then the orientation carries on.
 */
export class OrientationEightHoursLaterViewModel extends AbstractViewModel {

  constructor() {
    super();
    this.textId = 'eight-hours-later-text';
  }

  /**
   * @param {number} ms
   * @return {Promise<void>}
   */
  pause(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * @param {AbortSignal} signal
   * @return {Promise<void>}
   */
  async typeTitle(signal) {
    await this.pause(TYPE_START_MS);
    const element = document.getElementById(this.textId);
    for (let i = 1; i <= TITLE_TEXT.length; i++) {
      if (signal?.aborted || !element) {
        return;
      }
      element.textContent = TITLE_TEXT.slice(0, i);
      await this.pause(TYPE_CHAR_MS);
    }
  }

  render() {
    MenuPage.hideAndClearNav();

    MenuPage.setBodyContent(`
    <div class="full-screen-content-container eight-hours-later">
      <p id="${this.textId}" class="eight-hours-later-text" aria-label="${TITLE_TEXT}"></p>
    </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    const signal = MenuPage.router.navigationSignal;
    this.typeTitle(signal);
    setTimeout(() => {
      if (!signal?.aborted) {
        MenuPage.router.goto('Auth', 'orientation2');
      }
    }, EIGHT_HOURS_LATER_MS);
  }
}
