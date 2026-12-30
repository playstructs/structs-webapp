import {EVENTS} from "../constants/Events";

/**
 * The map ticker (Figma Ticker 3871:148911): a short feed of recent events above
 * the player's action bar.
 *
 * Per the design notes: a new line for each event; each line fades away on its
 * own after 6 seconds; the fade runs 2 seconds; at most 4 lines, and when a 5th
 * arrives the oldest is removed at once.
 *
 * Lines that arrive together (an objective completing gives several) come in one
 * at a time, REVEAL_GAP_MS apart, so each new line visibly pushes the others up.
 *
 * Lines wait, unshown and with their 6 seconds not started, while something
 * covers the map (a dialogue, the menu, the loading screen), so nothing expires
 * unseen. Code that opens or closes those calls Ticker.refresh().
 */
export class Ticker {

  static MAX_LINES = 4;

  static SHOW_MS = 6000;

  static FADE_MS = 2000;

  /** The least time between two lines appearing. */
  static REVEAL_GAP_MS = 500;

  static ELEMENT_ID = 'hud-ticker';

  /** @type {?Ticker} */
  static instance = null;

  /**
   * @param {object} [deps]
   * @param {Document} [deps.doc]
   * @param {{setTimeout: Function, clearTimeout: Function}} [deps.timers]
   * @param {function(): boolean} [deps.isBlocked] whether the map is covered
   */
  constructor({
    doc = globalThis.document,
    timers = {setTimeout: (...args) => setTimeout(...args), clearTimeout: (id) => clearTimeout(id)},
    isBlocked = null,
  } = {}) {
    this.doc = doc;
    this.timers = timers;
    this.isBlocked = isBlocked ?? (() => Ticker.isMapCovered(this.doc));
    this.container = null;
    /** @type {{element: HTMLElement, timer: ?number, fading: boolean, text: string, textHTML: ?string}[]} */
    this.lines = [];
    /** Lines waiting to appear, oldest first. */
    this.queue = [];
    /** Running while the gap after the last line to appear has not passed. */
    this.revealTimer = null;
  }

  /**
   * Creates the ticker inside the given element (the player's action bar, so it
   * always sits just above it) and makes it the instance Ticker.push() uses.
   *
   * @param {HTMLElement} parent
   * @return {Ticker}
   */
  mount(parent) {
    this.container = this.doc.createElement('div');
    this.container.id = Ticker.ELEMENT_ID;
    this.container.className = 'hud-ticker hidden';
    this.container.setAttribute('aria-live', 'polite');
    parent.appendChild(this.container);
    Ticker.instance = this;
    return this;
  }

  /**
   * @param {{iconHTML: string, text: string}} line text is plain text, not HTML
   */
  static push(line) {
    Ticker.instance?.push(line);
  }

  /**
   * Re-checks whether the map is covered and starts or holds line timers. Also
   * announces the change, for anything else waiting on a clear map (objective
   * dialogue).
   */
  static refresh() {
    Ticker.instance?.refresh();
    globalThis.window?.dispatchEvent?.(new CustomEvent(EVENTS.MAP_COVERAGE_CHANGED));
  }

  /**
   * @param {{iconHTML: string, text: string, textHTML?: string, status?: boolean}} line
   *   text is shown as plain text; textHTML, when given, is shown instead and
   *   must be escaped by the caller (used for amounts with a unit in small type).
   *   status marks a line that reports a state rather than an event ("Objectives
   *   Updated"): it is dropped while the same line is waiting or still showing,
   *   rather than stacked twice.
   */
  push({iconHTML = '', text, textHTML = null, status = false}) {
    if (!this.container) {
      return;
    }
    const same = other => other.text === text && other.textHTML === textHTML;
    if (status && (this.queue.some(same) || this.lines.some(line => !line.fading && same(line)))) {
      return;
    }
    this.queue.push({iconHTML, text, textHTML});
    // Only the last MAX_LINES could ever be on screen together, so older waiting
    // lines (piled up behind an open menu) are dropped rather than replayed.
    while (this.queue.length > Ticker.MAX_LINES) {
      this.queue.shift();
    }
    this.reveal();
  }

  /** Shows the next waiting line unless the map is covered or the last one has only just appeared. */
  reveal() {
    if (this.revealTimer !== null || this.queue.length === 0 || this.isBlocked()) {
      return;
    }
    this.show(this.queue.shift());
    this.revealTimer = this.timers.setTimeout(() => {
      this.revealTimer = null;
      this.reveal();
    }, Ticker.REVEAL_GAP_MS);
  }

  /**
   * @param {{iconHTML: string, text: string, textHTML: ?string}} entry
   */
  show({iconHTML, text, textHTML}) {
    while (this.lines.length >= Ticker.MAX_LINES) {
      this.remove(this.lines[0]);
    }

    const element = this.doc.createElement('div');
    element.className = 'hud-ticker-line';
    element.innerHTML = `${iconHTML}<span class="hud-ticker-text"></span>`;
    const textElement = element.querySelector('.hud-ticker-text');
    if (textHTML !== null) {
      textElement.innerHTML = textHTML;
    } else {
      textElement.textContent = text;
    }
    this.container.appendChild(element);

    const line = {element, timer: null, fading: false, text, textHTML};
    this.lines.push(line);
    this.container.classList.remove('hidden');
    this.startTimer(line);
  }

  refresh() {
    const blocked = this.isBlocked();
    for (const line of this.lines) {
      if (line.fading) {
        continue;
      }
      if (blocked && line.timer !== null) {
        // Covered before it faded: it gets its full time once the map is back.
        this.timers.clearTimeout(line.timer);
        line.timer = null;
      } else if (!blocked && line.timer === null) {
        this.startTimer(line);
      }
    }
    if (!blocked) {
      this.reveal();
    }
  }

  startTimer(line) {
    line.timer = this.timers.setTimeout(() => {
      line.fading = true;
      line.element.classList.add('sui-mod-hidden');
      line.timer = this.timers.setTimeout(() => this.remove(line), Ticker.FADE_MS);
    }, Ticker.SHOW_MS);
  }

  remove(line) {
    if (line.timer !== null) {
      this.timers.clearTimeout(line.timer);
      line.timer = null;
    }
    line.element.remove();
    this.lines = this.lines.filter(other => other !== line);
    if (this.lines.length === 0) {
      this.container?.classList.add('hidden');
    }
  }

  /**
   * @param {Document} doc
   * @return {boolean} true while a dialogue, the menu or the loading screen covers the map
   */
  static isMapCovered(doc) {
    const panel = doc?.getElementById?.('notification-dialogue');
    return (!!panel && !panel.classList.contains('hidden')) || Ticker.isMapCoveredByScreen(doc);
  }

  /**
   * @param {Document} doc
   * @return {boolean} true while the menu or loading screen covers the map, or the
   *   HUD is hidden: everything that covers it except the dialogue panel
   */
  static isMapCoveredByScreen(doc) {
    const hudContainer = doc?.getElementById?.('hud-container');

    return Ticker.isMenuOrLoadingScreenOpen(doc)
      || (!!hudContainer && hudContainer.classList.contains('hidden'));
  }

  /**
   * @param {Document} doc
   * @return {boolean}
   */
  static isMenuOrLoadingScreenOpen(doc) {
    const visible = id => {
      const element = doc?.getElementById?.(id);
      return !!element && !element.classList.contains('hidden');
    };

    return visible('menu-page-layout') || visible('loading-screen');
  }
}
