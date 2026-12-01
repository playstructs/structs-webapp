import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ObjectiveStateStore} from "./ObjectiveStateStore";
import {JournalRepository} from "../journal/JournalRepository";
import {STRUCT_CODEX_ENTRIES} from "../journal/JournalManifest";
import {JournalState} from "../journal/JournalState";
import {JOURNAL_ENTRIES} from "../journal/JournalManifest";
import {Ticker} from "../framework/Ticker";
import {t} from "../i18n/Copy";

/**
 * The Performance Review's shared pieces for the logged-in player: the synced
 * state store and the Journal content, plus the one Journal rule that needs no
 * objectives: a struct's first build unlocks its Codex entry.
 *
 * Starts once the player has a planet: after login, or, for a brand-new player,
 * on arriving at their first planet (signup never sends LoginCompleteEvent).
 * Not used in tutorial or spectator mode.
 */
export class ObjectiveServices {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {object} [deps]
   * @param {ObjectiveStateStore} [deps.store]
   * @param {JournalRepository} [deps.journal]
   * @param {function(): number} [deps.now]
   * @param {function({iconHTML: string, text: string}): void} [deps.tick]
   */
  constructor(gameState, guildAPI, {store = null, journal = null, now = () => Date.now(), tick = line => Ticker.push(line)} = {}) {
    this.gameState = gameState;
    this.store = store ?? new ObjectiveStateStore({guildAPI});
    this.journal = journal ?? new JournalRepository();
    this.now = now;
    this.tick = tick;
    this.playerId = null;
    this.ready = null;
    this.lifecycle = null;
  }

  /** Listens for the moments the player has a planet. Call once at startup. */
  init() {
    const startIfReady = () => this.startIfReady();
    window.addEventListener(EVENTS.LOGIN_COMPLETE, startIfReady);
    window.addEventListener(EVENTS.PLAYER_PLANET_CHANGED, startIfReady);
  }

  /** @return {Promise<void>} resolves when the store has the server copy merged in */
  whenReady() {
    return this.ready ?? new Promise(() => {});
  }

  startIfReady() {
    const keyPlayer = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER];
    const playerId = keyPlayer.id;
    if (!playerId || !keyPlayer.player?.planet_id) {
      return;
    }
    if (playerId === this.playerId) {
      // Same player, new planet: anything built there still counts.
      this.unlockForBuiltStructs(false);
      return;
    }

    this.lifecycle?.abort();
    this.lifecycle = new AbortController();
    this.playerId = playerId;
    window.addEventListener(EVENTS.STRUCT_BUILT, event => this.onStructBuilt(event.struct), {signal: this.lifecycle.signal});

    this.ready = this.store.start(playerId).then(() => {
      // Structs that already stand were built before this session: no ticker lines.
      this.unlockForBuiltStructs(false);
    });
  }

  /**
   * @param {Struct} struct
   */
  onStructBuilt(struct) {
    if (!struct || struct.owner !== this.playerId || !this.store.isLoaded()) {
      return;
    }
    const entryId = this.codexEntryFor(struct);
    if (entryId) {
      this.unlockJournalEntry(entryId, true);
    }
  }

  /**
   * @param {boolean} announce whether new unlocks get a ticker line
   */
  unlockForBuiltStructs(announce) {
    if (!this.store.isLoaded()) {
      return;
    }
    const structs = Object.values(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].structs ?? {});
    for (const struct of structs) {
      if (struct.owner === this.playerId && struct.isBuilt?.() && !struct.isDestroyed?.()) {
        const entryId = this.codexEntryFor(struct);
        if (entryId) {
          this.unlockJournalEntry(entryId, announce);
        }
      }
    }
  }

  /**
   * @param {Struct} struct
   * @return {?string}
   */
  codexEntryFor(struct) {
    const typeName = this.gameState.structTypes?.getStructTypeById(struct.type)?.type;
    return typeName ? STRUCT_CODEX_ENTRIES[typeName] ?? null : null;
  }

  /**
   * Unlocks a Journal entry unless it already is (brief: rewards are "unless
   * already unlocked"), with a ticker line when asked and newly unlocked.
   *
   * @param {string} entryId
   * @param {boolean} announce
   * @return {boolean} whether it was newly unlocked
   */
  unlockJournalEntry(entryId, announce) {
    const entry = JOURNAL_ENTRIES.get(entryId);
    if (!entry || JournalState.isUnlocked(entry, this.store.getState())) {
      return false;
    }
    this.store.apply({j: {[entryId]: {u: this.now()}}});
    if (announce) {
      this.journal.getTitle(entryId).then((title) => {
        const key = entry.list === 'codex' ? 'ticker.unlocked-codex' : 'ticker.unlocked-howto';
        this.tick({
          iconHTML: '<i class="sui-icon sui-icon-journal-document"></i>',
          text: t(key).replace('{title}', title),
        });
      }).catch(() => {});
    }
    return true;
  }

  /**
   * @param {string} entryId
   */
  markRead(entryId) {
    // Entries open from the start already count as read; recording them would only add writes.
    if (JOURNAL_ENTRIES.get(entryId)?.unlock === 'start') {
      return;
    }
    if (this.store.isLoaded() && !this.store.getState().j?.[entryId]?.r) {
      this.store.apply({j: {[entryId]: {r: this.now()}}});
    }
  }
}
