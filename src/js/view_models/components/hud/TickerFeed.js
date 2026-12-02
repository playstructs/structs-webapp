import {EVENTS} from "../../../constants/Events";
import {PLAYER_TYPES} from "../../../constants/PlayerTypes";
import {Ticker} from "../../../framework/Ticker";
import {NumberFormatter} from "../../../util/NumberFormatter";
import {StructStillBuilder} from "../../../builders/StructStillBuilder";
import {t} from "../../../i18n/Copy";
import {RichText} from "../../../util/RichText";

/**
 * Turns the player's asset changes into ticker lines: ore gained, Alpha Matter
 * gained, and structs deployed. Combat lines are not part of this ticker.
 *
 * A gain is measured against the last value seen, so the first value after
 * login is a baseline, never a line. After GRASS reconnects, the next value of
 * each may include changes made while disconnected (ore arrives as an absolute
 * balance; Alpha from AlphaRefreshManager's re-read), so it too is taken as the
 * baseline rather than announced as one large gain.
 */
export class TickerFeed {

  /**
   * @param {GameState} gameState
   * @param {object} [deps]
   * @param {function({iconHTML: string, text: string}): void} [deps.push]
   * @param {function(Struct): string} [deps.spriteHTML]
   */
  constructor(gameState, {push = line => Ticker.push(line), spriteHTML = null} = {}) {
    this.gameState = gameState;
    this.push = push;
    this.spriteHTML = spriteHTML ?? (struct => this.structSpriteHTML(struct));
    this.numberFormatter = new NumberFormatter();
    this.lastOre = null;
    this.lastAlpha = null;
    /** Take the next value as the baseline (set on a reconnect). */
    this.rebaseline = {ore: false, alpha: false};
    /** GRASS_CONNECTED fires on the first connect too; only later ones are reconnects. */
    this.connectedBefore = false;
    this.structStillBuilder = null;
    this.lifecycle = null;
  }

  start() {
    this.stop();
    this.lifecycle = new AbortController();
    const options = {signal: this.lifecycle.signal};

    window.addEventListener(EVENTS.ORE_COUNT_CHANGED, event => this.onOreCountChanged(event), options);
    window.addEventListener(EVENTS.ALPHA_COUNT_CHANGED, event => this.onAlphaCountChanged(event), options);
    window.addEventListener(EVENTS.STRUCT_BUILT, event => this.onStructBuilt(event), options);
    window.addEventListener(EVENTS.LOGIN_COMPLETE, () => this.resetBaselines(), options);
    window.addEventListener(EVENTS.GRASS_CONNECTED, () => this.onGrassConnected(), options);
  }

  onGrassConnected() {
    if (!this.connectedBefore) {
      this.connectedBefore = true;
      return;
    }
    this.rebaseline = {ore: true, alpha: true};
  }

  stop() {
    this.lifecycle?.abort();
    this.lifecycle = null;
  }

  resetBaselines() {
    const player = this.player();
    this.lastOre = TickerFeed.wholeAmount(player?.ore);
    this.lastAlpha = TickerFeed.wholeAmount(player?.alpha);
    this.rebaseline = {ore: false, alpha: false};
  }

  onOreCountChanged(event) {
    if (event.playerType !== PLAYER_TYPES.PLAYER) {
      return;
    }
    const ore = TickerFeed.wholeAmount(this.player()?.ore);
    if (ore !== null && this.rebaseline.ore) {
      this.rebaseline.ore = false;
      this.lastOre = ore;
      return;
    }
    if (ore !== null && this.lastOre !== null && ore > this.lastOre) {
      this.push({iconHTML: '<i class="sui-icon sui-icon-alpha-ore"></i>', ...this.amountLine('ticker.alpha-ore', ore - this.lastOre)});
    }
    if (ore !== null) {
      this.lastOre = ore;
    }
  }

  onAlphaCountChanged(event) {
    if (event.playerType !== PLAYER_TYPES.PLAYER) {
      return;
    }
    const alpha = TickerFeed.wholeAmount(this.player()?.alpha);
    if (alpha !== null && this.rebaseline.alpha) {
      this.rebaseline.alpha = false;
      this.lastAlpha = alpha;
      return;
    }
    if (alpha !== null && this.lastAlpha !== null && alpha > this.lastAlpha) {
      this.push({iconHTML: '<i class="sui-icon sui-icon-alpha-matter"></i>', ...this.amountLine('ticker.alpha-matter', alpha - this.lastAlpha)});
    }
    if (alpha !== null) {
      this.lastAlpha = alpha;
    }
  }

  /**
   * @param {string} key copy with an {n} for the amount
   * @param {bigint} grams
   * @return {{text: string, textHTML: string}} "+1g Alpha Ore", with the unit in small type for display
   */
  amountLine(key, grams) {
    const copy = t(key);
    return {
      text: copy.replace('{n}', this.numberFormatter.formatGrams(grams)),
      textHTML: RichText.escape(copy).replace('{n}', this.numberFormatter.formatGramsHTML(grams)),
    };
  }

  onStructBuilt(event) {
    const struct = event.struct;
    if (!struct || struct.owner !== this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id) {
      return;
    }
    this.push({iconHTML: this.spriteHTML(struct), text: t('ticker.deployed')});
  }

  /**
   * The struct's own still (the same art as the map), shrunk into the ticker's
   * 16px sprite box.
   *
   * @param {Struct} struct
   * @return {string}
   */
  structSpriteHTML(struct) {
    try {
      const structType = this.gameState.structTypes.getStructTypeById(struct.type);
      this.structStillBuilder ??= new StructStillBuilder(this.gameState);
      return `<span class="hud-ticker-sprite">${this.structStillBuilder.build(structType).renderHTML()}</span>`;
    } catch (error) {
      return '<i class="sui-icon-sm icon-deploy"></i>';
    }
  }

  player() {
    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player;
  }

  /**
   * @param {*} amount a whole-unit display amount (number or digit string)
   * @return {?bigint} exact, so large balances compare correctly
   */
  static wholeAmount(amount) {
    if (amount === null || amount === undefined) {
      return null;
    }
    const digits = String(amount);
    if (/^[0-9]+$/.test(digits)) {
      return BigInt(digits);
    }
    const number = Number(amount);
    return Number.isFinite(number) && number >= 0 ? BigInt(Math.trunc(number)) : null;
  }
}
