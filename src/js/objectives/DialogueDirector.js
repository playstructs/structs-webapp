import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {OBJECTIVES} from "./definitions/index";
import {presentationFor} from "./speakers";
import {POINT_AT} from "./definitions/builders";
import {MapDialogueInterrupted} from "../framework/MapDialogue";
import {RichText} from "../util/RichText";
import {t} from "../i18n/Copy";
import {ObjectiveStateChangedEvent} from "../events/ObjectiveStateChangedEvent";

/**
 * Objectives given in the same moment are announced this far apart, counted
 * from the end of one's dialogue to the start of the next, so a new player is
 * not read nine lines in a row. Confirmed by design (plan TODO-4); set to 0 to
 * play everything straight through.
 */
export const ACQUISITION_SPACING_MS = 30000;

/** How long a tab waits before asking again while another tab is playing dialogue. */
export const LOCK_RETRY_MS = 2000;

/**
 * Plays Performance Review dialogue when the player is on their map with nothing
 * else open.
 *
 * What to play comes from the state document: an objective given (o.a) whose
 * s['dlg.<id>.a'] is unset has acquisition lines pending, and likewise for
 * completion. Flags are set when a batch finishes, so dialogue missed by a
 * reload plays next time, on whichever device the player is using. Scripted
 * sequences (arrival, intro) are queued by the engine and play first.
 *
 * An objective is disclosed once its dialogue has begun (isDisclosed): until
 * then the Objectives panel leaves it out, so objectives given together appear
 * one by one as each is announced.
 */
export class DialogueDirector {

  /**
   * @param {object} deps
   * @param {GameState} deps.gameState
   * @param {ObjectiveStateStore} deps.store
   * @param {object} deps.mapDialogue MapDialogue (show, hide)
   * @param {?object} deps.briefing BriefingTemplate instance (show) and close()
   * @param {?object} deps.pointer TutorialPointer-like (pointAt, hide)
   * @param {function(): boolean} [deps.isMapClear]
   * @param {function(): number} [deps.now]
   * @param {{setTimeout: Function, clearTimeout: Function}} [deps.timers]
   * @param {?object} [deps.locks] navigator.locks
   */
  constructor({
    gameState,
    store,
    mapDialogue,
    briefing = null,
    closeBriefing = () => {},
    pointer = null,
    isMapClear = null,
    now = () => Date.now(),
    timers = {setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id)},
    locks = globalThis.navigator?.locks ?? null,
  }) {
    this.gameState = gameState;
    this.store = store;
    this.mapDialogue = mapDialogue;
    this.briefing = briefing;
    this.closeBriefing = closeBriefing;
    this.pointer = pointer;
    this.isMapClear = isMapClear ?? (() => DialogueDirector.isPlayerOnMap(gameState));
    this.now = now;
    this.timers = timers;
    this.locks = locks;

    /** @type {{id: string, steps: object[], onEnd: Function, start: number}[]} */
    this.sequences = [];
    /** Where an interrupted batch resumes, by batch key. */
    this.resumeAt = new Map();
    /** Objectives whose dialogue has begun but not finished (finishing sets dlg.<id>.a). */
    this.disclosing = new Set();
    this.playing = false;
    /**
     * The last objective announced: when it was given (o.a) and when its
     * dialogue ended. Anything given no later than it waits out the spacing.
     */
    this.lastAnnounced = {givenAt: -Infinity, endedAt: 0};
    this.retryTimer = null;
    this.lifecycle = null;
  }

  /** Listens for the map becoming clear. */
  start() {
    this.stop();
    this.lifecycle = new AbortController();
    window.addEventListener(EVENTS.MAP_COVERAGE_CHANGED, () => this.refresh(), {signal: this.lifecycle.signal});
  }

  stop() {
    this.lifecycle?.abort();
    this.lifecycle = null;
    this.sequences = [];
    this.disclosing.clear();
    if (this.retryTimer !== null) {
      this.timers.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  /**
   * @param {string} id sets state.s[id] when it finishes
   * @param {object[]} steps
   * @param {Function} [onEnd]
   */
  enqueueSequence(id, steps, onEnd = () => {}) {
    if (this.sequences.some(sequence => sequence.id === id)) {
      return;
    }
    this.sequences.push({id, steps, onEnd});
    this.refresh();
  }

  /**
   * @return {{key: string, kind: string, steps: object[], at: number, finish: function(): void}[]}
   *   pending batches in play order
   */
  pendingBatches() {
    const state = this.store.getState();
    // A sequence another tab already played is marked in the state (finish below).
    const batches = this.sequences.filter(sequence => !state.s?.[sequence.id]).map(sequence => ({
      key: `seq.${sequence.id}`,
      kind: 'sequence',
      steps: sequence.steps,
      at: 0,
      finish: () => {
        this.sequences = this.sequences.filter(other => other !== sequence);
        this.store.apply({s: {[sequence.id]: this.now()}});
        sequence.onEnd();
      },
    }));

    const objectiveBatches = [];
    for (const definition of OBJECTIVES) {
      const entry = state.o?.[definition.id];
      const seen = state.s ?? {};
      const acquisitionKey = `dlg.${definition.id}.a`;
      const completionKey = `dlg.${definition.id}.c`;

      // Already complete: its acquisition lines would be stale, so only the completion plays.
      if (entry?.a && !entry.c && !seen[acquisitionKey]) {
        objectiveBatches.push({
          key: acquisitionKey,
          kind: 'acquisition',
          objectiveId: definition.id,
          steps: definition.acquisitionDialogue,
          at: entry.a,
          finish: () => this.store.apply({s: {[acquisitionKey]: this.now()}}),
        });
      }
      if (entry?.c && !seen[completionKey]) {
        objectiveBatches.push({
          key: completionKey,
          kind: 'completion',
          objectiveId: definition.id,
          steps: definition.completionDialogue,
          at: entry.c,
          finish: () => this.store.apply({s: {[acquisitionKey]: this.now(), [completionKey]: this.now()}}),
        });
      }
    }

    // In the order things happened; a completion before the acquisition it unlocked.
    // One evaluation stamps everything it changes with the same time, so ties
    // keep definition order (the sort is stable): the comparator must return 0
    // for two batches of the same kind, or a tie would be reshuffled.
    const kindOrder = batch => (batch.kind === 'completion' ? 0 : 1);
    objectiveBatches.sort((a, b) => a.at - b.at || kindOrder(a) - kindOrder(b));
    return [...batches, ...objectiveBatches];
  }

  /** Plays the next pending batch if the map is clear and nothing is playing. */
  refresh() {
    if (this.playing || !this.lifecycle) {
      return;
    }
    const pending = this.pendingBatches();
    if (pending.length === 0 || !this.isMapClear()) {
      return;
    }

    // A completion need not wait out the spacing between two new objectives.
    const next = pending.find(batch => this.spacingWait(batch) === 0);
    if (!next) {
      this.refreshLater(this.spacingWait(pending[0]));
      return;
    }

    this.playing = true;
    let lockBusy = false;
    const play = () => this.playBatch(next);
    const run = this.locks
      ? this.locks.request(`objectives-dialogue:${this.playerId()}`, {ifAvailable: true}, lock => {
        if (!lock) {
          lockBusy = true;
          return null;
        }
        return play();
      })
      : play();

    return Promise.resolve(run)
      .catch(error => console.warn('[Objectives] dialogue failed:', error))
      .finally(() => {
        this.playing = false;
        // Another tab is playing: ask again later rather than at once, or the
        // two would spin on the lock for as long as its dialogue stays open.
        if (lockBusy) {
          this.refreshLater(LOCK_RETRY_MS);
        } else {
          this.refresh();
        }
      });
  }

  /** @param {number} delayMs */
  refreshLater(delayMs) {
    if (this.retryTimer !== null) {
      return;
    }
    this.retryTimer = this.timers.setTimeout(() => {
      this.retryTimer = null;
      this.refresh();
    }, delayMs);
  }

  /**
   * An objective given alongside (or before) the last one announced waits until
   * the spacing has passed; one given since, such as the next objective a
   * completion just unlocked, plays at once. Other dialogue never waits.
   *
   * @return {number} ms to hold the batch
   */
  spacingWait(batch) {
    if (batch.kind !== 'acquisition' || batch.at > this.lastAnnounced.givenAt) {
      return 0;
    }
    return Math.max(0, this.lastAnnounced.endedAt + ACQUISITION_SPACING_MS - this.now());
  }

  /**
   * @param {string} objectiveId
   * @return {boolean} whether the player has been told of this objective, so the
   *   Objectives panel may list it
   */
  isDisclosed(objectiveId) {
    return DialogueDirector.wasDisclosed(this.store.getState(), objectiveId) || this.disclosing.has(objectiveId);
  }

  /**
   * @param {object} state
   * @param {string} objectiveId
   * @return {boolean} whether its acquisition dialogue has finished (or, for an
   *   objective completed first, its completion dialogue), or catch-up skipped it
   */
  static wasDisclosed(state, objectiveId) {
    return !!state.s?.[`dlg.${objectiveId}.a`];
  }

  /** Lists the objective in the panel from the batch's first line. */
  disclose(batch) {
    if (!batch.objectiveId || this.isDisclosed(batch.objectiveId)) {
      return;
    }
    this.disclosing.add(batch.objectiveId);
    window.dispatchEvent(new ObjectiveStateChangedEvent());
  }

  /**
   * @param {object} batch
   */
  async playBatch(batch) {
    // Another tab may have played it while this one waited for the lock.
    if (!this.pendingBatches().some(other => other.key === batch.key)) {
      return;
    }
    // The lock is granted later than refresh() looked: a raid dialogue or the
    // menu may have opened since. Its coverage change calls refresh() again.
    if (!this.isMapClear()) {
      return;
    }

    let usedBriefing = false;
    let shownAny = false;
    const vars = {planet: this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].planet?.name ?? ''};

    for (let index = this.resumeAt.get(batch.key) ?? 0; index < batch.steps.length; index++) {
      const step = batch.steps[index];
      const text = t(step.textKey);
      if (text === '' || (step.once && this.store.getState().s?.[step.once])) {
        continue;
      }

      const html = RichText.render(text, vars);
      const speaker = presentationFor(step.speaker);
      this.disclose(batch);
      shownAny = true;

      try {
        if (step.screen && this.briefing) {
          if (!usedBriefing) {
            // The last map line stays up between lines; the briefing has its own panel.
            this.mapDialogue.hide();
          }
          usedBriefing = true;
          await this.briefing.show(step.screen, html, speaker);
        } else {
          if (usedBriefing) {
            this.closeBriefing();
            usedBriefing = false;
          }
          this.pointAt(step.pointAt);
          await this.showLine(html, step, speaker);
        }
      } catch (error) {
        // Opening the menu is what a line pointing at the portrait asks for: it has done its job.
        const followed = error?.reason === MapDialogueInterrupted.COVERED && step.pointAt === POINT_AT.PORTRAIT;
        if (followed && step.once) {
          this.store.apply({s: {[step.once]: this.now()}});
        }
        // Otherwise another dialogue or the menu took over: resume at this line later.
        this.resumeAt.set(batch.key, followed ? index + 1 : index);
        this.clearPointer();
        return;
      } finally {
        this.clearPointer();
      }

      if (step.once) {
        this.store.apply({s: {[step.once]: this.now()}});
      }
    }

    if (usedBriefing) {
      this.closeBriefing();
    }
    this.mapDialogue.hide();
    this.resumeAt.delete(batch.key);
    batch.finish();
    this.disclosing.delete(batch.objectiveId);
    // A batch with nothing left to say (all lines once-only, or no copy) holds nothing back.
    if (shownAny && batch.kind === 'acquisition') {
      this.lastAnnounced = {givenAt: batch.at, endedAt: this.now()};
    }
  }

  showLine(html, step, speaker) {
    const shown = this.mapDialogue.show(html, {
      position: step.position,
      indicatorHTML: speaker.indicatorHTML,
      onIndicatorMounted: speaker.onIndicatorMounted,
      theme: speaker.theme,
      okButton: !step.autoAdvanceMs,
    });
    if (!step.autoAdvanceMs) {
      return shown;
    }
    return Promise.race([
      shown,
      new Promise(resolve => this.timers.setTimeout(resolve, step.autoAdvanceMs)),
    ]);
  }

  pointAt(target) {
    if (!this.pointer || !target) {
      return;
    }
    if (target === 'objectives-button') {
      this.pointer.pointAt(() => document.getElementById('hud-objectives-btn'), 'up');
    } else if (target === 'portrait') {
      this.pointer.pointAt(() => document.querySelector('#action-bar-player .sui-screen-portrait'), 'down');
    }
  }

  clearPointer() {
    this.pointer?.hide();
  }

  playerId() {
    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
  }

  /**
   * @param {GameState} gameState
   * @return {boolean} the player is on their Alpha Base with no menu, loading
   *   screen or other dialogue in the way
   */
  static isPlayerOnMap(gameState) {
    const hidden = id => {
      const element = document.getElementById(id);
      return !element || element.classList.contains('hidden');
    };
    return !!gameState.keyPlayers[PLAYER_TYPES.PLAYER].player
      && gameState.activeMapContainerId === MAP_CONTAINER_IDS.ALPHA_BASE
      && hidden('loading-screen')
      && hidden('menu-page-layout')
      && hidden('notification-dialogue');
  }
}
