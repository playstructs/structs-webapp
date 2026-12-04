import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ObjectiveStateStore} from "./ObjectiveStateStore";
import {JournalRepository} from "../journal/JournalRepository";
import {STRUCT_CODEX_ENTRIES} from "../journal/JournalManifest";
import {JournalState} from "../journal/JournalState";
import {JOURNAL_ENTRIES} from "../journal/JournalManifest";
import {Ticker} from "../framework/Ticker";
import {t} from "../i18n/Copy";
import {ObjectiveEngine} from "./ObjectiveEngine";
import {DialogueDirector} from "./DialogueDirector";
import {FeatureGates} from "./FeatureGates";
import {MapDialogue} from "../framework/MapDialogue";
import {BriefingTemplate} from "../view_models/templates/BriefingTemplate";
import {TutorialPointer} from "../tutorial/TutorialPointer";
import {ObjectivesButtonComponent} from "../view_models/components/hud/ObjectivesButtonComponent";
import {ObjectivesOffcanvas} from "../view_models/components/offcanvas/ObjectivesOffcanvas";
import {ObjectiveStateChangedEvent} from "../events/ObjectiveStateChangedEvent";
import {FEATURE_FLAGS} from "../constants/FeatureFlags";
import {JOURNAL_UNLOCK} from "../journal/JournalManifest";
import {OBJECTIVES} from "./definitions/index";

/**
 * The Performance Review for the logged-in player: the synced state store, the
 * Journal content and its struct rule (a struct's first build unlocks its Codex
 * entry), and the objectives engine with its dialogue director and panel.
 *
 * Starts once the player has a planet: after login, or, for a brand-new player,
 * on arriving at their first planet (signup never sends LoginCompleteEvent).
 * Not used in tutorial or spectator mode.
 *
 * With FEATURE_FLAGS.OBJECTIVES off only the Journal half runs: the store (which
 * also records Journal unlocks and reads) and the struct build rule.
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
   * @param {?GrassManager} [deps.grassManager] for the ledger facts listener
   */
  constructor(gameState, guildAPI, {
    store = null,
    journal = null,
    now = () => Date.now(),
    tick = line => Ticker.push(line),
    grassManager = null,
  } = {}) {
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.store = store ?? new ObjectiveStateStore({guildAPI});
    this.journal = journal ?? new JournalRepository();
    this.now = now;
    this.tick = tick;
    this.grassManager = grassManager;
    this.playerId = null;
    this.ready = null;
    this.lifecycle = null;
    this.engine = null;
    this.director = null;
    /** Set by index.js on the first boot after finishing the tutorial. */
    this.arrivedFromTutorial = false;
  }

  /** Listens for the moments the player has a planet. Call once at startup. */
  init() {
    const startIfReady = () => this.startIfReady();
    window.addEventListener(EVENTS.LOGIN_COMPLETE, startIfReady);
    window.addEventListener(EVENTS.PLAYER_PLANET_CHANGED, startIfReady);
    window.addEventListener(EVENTS.OBJECTIVE_STATE_CHANGED, () => this.updateObjectivesButton());

    // The Field Generator gate applies once the player's history is known (catch-up done).
    FeatureGates.stateProvider = () => {
      const state = this.store.isLoaded() ? this.store.getState() : null;
      return state?.s?.catchup ? state : null;
    };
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
    const lifecycle = new AbortController();
    this.lifecycle = lifecycle;
    this.playerId = playerId;
    // The previous player's engine and dialogue must not act on the store while it loads the new player.
    this.engine?.stop();
    this.director?.stop();
    window.addEventListener(EVENTS.STRUCT_BUILT, event => this.onStructBuilt(event.struct), {signal: lifecycle.signal});

    this.ready = this.store.start(playerId).then(() => {
      if (lifecycle.signal.aborted) {
        return;
      }
      // Structs that already stand were built before this session: no ticker lines.
      this.unlockForBuiltStructs(false);
      if (FEATURE_FLAGS.OBJECTIVES) {
        this.startObjectives();
      }
    });
  }

  startObjectives() {
    this.engine?.stop();
    this.director?.stop();

    this.director = new DialogueDirector({
      gameState: this.gameState,
      store: this.store,
      mapDialogue: MapDialogue,
      briefing: new BriefingTemplate(this.gameState),
      closeBriefing: () => BriefingTemplate.close(),
      pointer: new TutorialPointer(),
    });
    this.engine = new ObjectiveEngine({
      gameState: this.gameState,
      store: this.store,
      guildAPI: this.guildAPI,
      grassManager: this.grassManager,
      director: this.director,
      unlockJournalEntry: (entryId, announce) => this.unlockJournalEntry(entryId, announce),
      tick: this.tick,
      now: this.now,
    });

    this.director.start();
    // One subscription per session, not one more for every player signed in.
    this.unsubscribeStore?.();
    this.unsubscribeStore = this.store.subscribe((state, source) => {
      if (source === 'remote') {
        // Another tab or device changed something: update quietly, then let the
        // engine and director see it.
        window.dispatchEvent(new ObjectiveStateChangedEvent());
        this.engine?.requestEvaluate();
      }
    });
    this.engine.start({arrivedFromTutorial: this.arrivedFromTutorial})
      .then(() => this.updateObjectivesButton())
      .catch(error => console.warn('[Objectives] engine failed to start:', error));
  }

  /**
   * @param {string} objectiveId
   * @return {boolean} whether its dialogue has told the player of it, so the panel lists it
   */
  isDisclosed(objectiveId) {
    return this.director?.isDisclosed(objectiveId)
      ?? DialogueDirector.wasDisclosed(this.store.getState(), objectiveId);
  }

  /** Shows the Objectives button once the player has been told of an objective. */
  updateObjectivesButton() {
    // Until the store has loaded, keep what primeObjectivesButton decided.
    if (!this.store.isLoaded()) {
      return;
    }
    ObjectivesButtonComponent.setVisible(
      ObjectiveServices.showsObjectivesButton(this.store.getState(), objectiveId => this.isDisclosed(objectiveId))
    );
  }

  /**
   * Call before the HUD is first drawn: decides the Objectives button from this
   * browser's saved copy, so a returning player's button is there with the
   * status bar instead of appearing once the server answers. Objectives are
   * never taken back, so the saved copy can't show a button the server wouldn't.
   */
  primeObjectivesButton() {
    const playerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
    ObjectivesButtonComponent.setVisible(ObjectiveServices.showsObjectivesButton(this.store.peekLocal(playerId)));
  }

  /**
   * @param {object} state
   * @param {function(string): boolean} [isDisclosed]
   * @return {boolean} whether the player has been told of an objective they hold
   */
  static showsObjectivesButton(state, isDisclosed = objectiveId => DialogueDirector.wasDisclosed(state, objectiveId)) {
    return FEATURE_FLAGS.OBJECTIVES
      && OBJECTIVES.some(definition => state.o?.[definition.id]?.a && isDisclosed(definition.id));
  }

  openObjectivesPanel() {
    if (!FEATURE_FLAGS.OBJECTIVES) {
      return;
    }
    new ObjectivesOffcanvas(this.gameState, this).render();
  }

  /**
   * @param {string} objectiveId
   */
  dismissObjective(objectiveId) {
    if (this.store.getState().o?.[objectiveId]?.c) {
      this.store.apply({o: {[objectiveId]: {d: this.now()}}});
      window.dispatchEvent(new ObjectiveStateChangedEvent());
    }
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
    const entry = JOURNAL_ENTRIES.get(entryId);
    if (!entry || JournalState.unlockRule(entry) === JOURNAL_UNLOCK.START) {
      return;
    }
    if (this.store.isLoaded() && !this.store.getState().j?.[entryId]?.r) {
      this.store.apply({j: {[entryId]: {r: this.now()}}});
    }
  }
}
