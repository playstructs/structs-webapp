import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {EVENTS} from "../constants/Events";

const DAY_MS = 24 * 60 * 60 * 1000;

export class BlockListener extends AbstractGrassListener {

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super('BLOCK');
    this.gameState = gameState;
    /** @type {number|null} UTC day of the latest block, by its own time rather than this device's. */
    this.day = null;
  }

  handler(messageData) {
    if (
      messageData.category === 'block'
      && messageData.subject === 'consensus'
    ) {
      const time = Date.parse(messageData.updated_at);
      this.gameState.setCurrentBlockHeight(messageData.height, time);
      window.dispatchEvent(new CustomEvent(EVENTS.BLOCK_HEIGHT_CHANGED));

      const day = Math.floor(time / DAY_MS);
      const isReset = this.day !== null && day > this.day;
      this.day = day;
      if (isReset) {
        window.dispatchEvent(new CustomEvent(EVENTS.DAILY_RESET));
      }
    }
  }
}
