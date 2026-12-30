import {EVENTS} from "../constants/Events";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {NotificationDialogueSequenceFactory} from "../factories/NotificationDialogueSequenceFactory";
import {NotificationDialogue} from "../framework/NotificationDialogue";
import {Ticker} from "../framework/Ticker";
import {ProductionCompleteListener} from "../grass_listeners/ProductionCompleteListener";

/**
 * Tells the player when an extraction or refinement completes. The dialogues
 * wait, in order, until the player is on their own planet's map with nothing
 * covering it: opening one over a raid result would replace it, and the actions
 * that follow the result would never run. They also wait for the side panel
 * (Extractor, Refinery, Objectives...), which would hide the message behind it.
 *
 * If the menu or loading screen opens over one, or another dialogue takes the
 * panel, it goes back to the front of the queue. The end of the player's own raid
 * does this: the menu opens only once their fleet has been read again.
 */
export class ProductionCompleteDialogueManager {

  /**
   * @param {GameState} gameState
   * @param {GrassManager} grassManager
   * @param {object} [deps]
   * @param {NotificationDialogueSequenceFactory} [deps.sequenceFactory]
   * @param {function(Function): void} [deps.defer] runs a callback once the current code has finished
   */
  constructor(gameState, grassManager, {
    sequenceFactory = new NotificationDialogueSequenceFactory(),
    defer = callback => queueMicrotask(callback),
  } = {}) {
    this.gameState = gameState;
    this.grassManager = grassManager;
    this.sequenceFactory = sequenceFactory;
    this.defer = defer;
    /** @type {{playerId: string, sequenceName: string, params: object}[]} */
    this.queue = [];
    /** The queue item whose dialogue is open, if any. */
    this.showing = null;
    this.isShowScheduled = false;
  }

  /** Call once at startup. */
  init() {
    this.grassManager.registerListener(new ProductionCompleteListener(
      this.gameState,
      (sequenceName, params) => this.enqueue(sequenceName, params)
    ));
    // Every way back to the player's own map closes the menu, so this covers map switches too.
    window.addEventListener(EVENTS.MAP_COVERAGE_CHANGED, () => {
      this.withdrawIfCovered();
      this.scheduleShow();
    });
    window.addEventListener(EVENTS.OFFCANVAS_CLOSED, () => this.scheduleShow());
    window.addEventListener(EVENTS.NOTIFICATION_DIALOGUE_SHOWN, () => this.requeueShowing());
  }

  /**
   * @param {string} sequenceName See NOTIFICATION_DIALOGUE_SEQUENCES
   * @param {object} params
   */
  enqueue(sequenceName, params) {
    this.queue.push({playerId: this.playerId(), sequenceName, params});
    this.scheduleShow();
  }

  /**
   * A dialogue sequence reports the map as clear part-way through starting and
   * ending, so look only once the code that changed the coverage has finished.
   */
  scheduleShow() {
    if (this.isShowScheduled || this.queue.length === 0) {
      return;
    }
    this.isShowScheduled = true;
    this.defer(() => {
      this.isShowScheduled = false;
      this.showNext();
    });
  }

  showNext() {
    this.queue = this.queue.filter(item => item.playerId === this.playerId());
    if (
      this.queue.length === 0
      || this.gameState.activeMapContainerId !== MAP_CONTAINER_IDS.ALPHA_BASE
      || Ticker.isMapCovered(document)
      || this.isSidePanelOpen()
    ) {
      return;
    }
    const item = this.queue.shift();
    const sequence = this.sequenceFactory.make(item.sequenceName, item.params);
    sequence.actionOnSequenceEnd = () => {
      this.showing = null;
    };
    sequence.start();
    // Only now, as starting it announces a dialogue taking the panel.
    this.showing = item;
  }

  /** @return {boolean} */
  isSidePanelOpen() {
    const panel = document.getElementById('sui-offcanvas');
    return !!panel && !panel.classList.contains('hidden');
  }

  /**
   * Takes the open dialogue down when the menu or loading screen covers the map.
   * A hidden HUD does not count, unlike for MapDialogue: this dialogue hides it.
   */
  withdrawIfCovered() {
    if (this.showing && Ticker.isMenuOrLoadingScreenOpen(document)) {
      this.requeueShowing();
      NotificationDialogue.hideAndClearDialoguePanel();
    }
  }

  /** Puts the open dialogue back at the front of the queue; its panel is left alone. */
  requeueShowing() {
    if (this.showing) {
      this.queue.unshift(this.showing);
      this.showing = null;
    }
  }

  playerId() {
    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
  }
}
