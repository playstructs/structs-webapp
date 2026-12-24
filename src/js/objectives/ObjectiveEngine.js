import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {STRUCT_UNIT_DEFENSES, STRUCT_WEAPON_CONTROL, STRUCT_WEAPON_SYSTEM} from "../constants/StructConstants";
import {OBJECTIVES, OBJECTIVES_BY_ID, ARRIVAL, INTRO, OBJECTIVES_MENU_HINT, JOURNAL_INTRO} from "./definitions/index";
import {check, CONTEXT_SOURCES} from "./conditions";
import {OBJECTIVE_FACTS, ObjectiveFactListener, stepFact} from "../grass_listeners/ObjectiveFactListener";
import {ObjectiveStateChangedEvent} from "../events/ObjectiveStateChangedEvent";
import {t} from "../i18n/Copy";

/** Objectives that ledger history can complete. */
const HISTORY_OBJECTIVES = OBJECTIVES.filter(definition => ['history', 'step-done'].includes(definition.completion.kind));

/** How often a tab coming back into view may re-read the ledger history. */
const FACTS_REFRESH_MS = 60000;

/** Waits between failed history reads; the last repeats. */
const FACTS_RETRY_MS = [5000, 15000, 60000, 300000];

/**
 * How old a player's first Command Ship has to be before its absence means it was
 * lost. A newer one may simply not have reached this page yet: NewPlanetListener
 * goes on looking for it for ten minutes.
 */
const COMMAND_SHIP_LATE_MS = 15 * 60 * 1000;

const MOVE_CMD_SHIP = 'combat.move-cmd-ship';

/**
 * Decides when Performance Review objectives are given and completed, and
 * grants their rewards. Dialogue is left to the DialogueDirector, which plays
 * whatever the state document says has not been seen yet.
 *
 * Conditions are "has ever" questions about facts every device receives (the
 * ledger, the game state), so it does not matter which device, agent or CLI
 * did the work, or whether this tab was open at the time (plan 2, 7).
 */
export class ObjectiveEngine {

  /**
   * @param {object} deps
   * @param {GameState} deps.gameState
   * @param {ObjectiveStateStore} deps.store
   * @param {GuildAPI} deps.guildAPI
   * @param {?GrassManager} deps.grassManager
   * @param {DialogueDirector} deps.director
   * @param {function(string, boolean): boolean} deps.unlockJournalEntry
   * @param {function({iconHTML: string, text: string}): void} deps.tick
   * @param {function(): number} [deps.now]
   * @param {function(Function): void} [deps.defer] coalescing hook (queueMicrotask)
   * @param {{setTimeout: Function, clearTimeout: Function}} [deps.timers]
   */
  constructor({
    gameState,
    store,
    guildAPI,
    grassManager = null,
    director,
    unlockJournalEntry,
    tick,
    now = () => Date.now(),
    defer = callback => queueMicrotask(callback),
    timers = {setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id)},
  }) {
    this.gameState = gameState;
    this.store = store;
    this.guildAPI = guildAPI;
    this.grassManager = grassManager;
    this.director = director;
    this.unlockJournalEntry = unlockJournalEntry;
    this.tick = tick;
    this.now = now;
    this.defer = defer;
    this.timers = timers;

    this.ready = false;
    this.evaluationQueued = false;
    this.lifecycle = null;
    this.factListener = null;
    this.lastFactsAt = 0;
    /** The history read in flight for this session, if any. */
    this.factsRead = null;
    /** Another read was asked for while one was in flight. */
    this.factsAgain = false;
    this.factsRetryTimer = null;
    this.factsFailures = 0;
  }

  /**
   * Attaches listeners first (buffering until ready), then runs catch-up and the
   * intro sequences, then evaluates. Call once the store has the server copy.
   *
   * @return {Promise<void>}
   */
  async start() {
    this.stop();
    const lifecycle = new AbortController();
    this.lifecycle = lifecycle;
    this.attachListeners();

    let facts = null;
    if (!this.state().s?.catchup) {
      facts = await this.readFactsUntilDone(lifecycle);
      // Stopped or restarted (another player signed in) while history loaded.
      if (lifecycle.signal.aborted) {
        return;
      }
      this.catchUp(facts);
    }

    this.noticeLostCommandShip(lifecycle, facts).catch(error => {
      console.warn('[Objectives] Command Ship check failed:', error);
    });

    const s = this.state().s ?? {};
    // Decided from what the player has seen, not from how this page was opened, so
    // a reload part way through does not lose the briefing. It leads into the
    // intro: anyone past that is no longer arriving.
    if (!s.arrival && !s.intro) {
      this.director.enqueueSequence('arrival', ARRIVAL);
    }
    if (!s.intro) {
      this.director.enqueueSequence('intro', INTRO, () => {
        this.store.apply({s: {intro: this.now(), 'trigger.intro': this.now()}});
        this.requestEvaluate();
      });
    }
    const missed = this.missedFirstObjectiveLines();
    if (missed.length > 0) {
      this.director.enqueueSequence('first-objective-hints', missed);
    }

    this.recordProduction();
    this.ready = true;
    this.evaluate();
    this.refreshFactsIfNeeded(true);
  }

  stop() {
    this.lifecycle?.abort();
    this.lifecycle = null;
    if (this.factListener && this.grassManager) {
      this.grassManager.unregisterListener?.(this.factListener.name);
    }
    this.factListener = null;
    this.ready = false;
    this.factsRead = null;
    this.factsAgain = false;
    this.factsFailures = 0;
    if (this.factsRetryTimer !== null) {
      this.timers.clearTimeout(this.factsRetryTimer);
      this.factsRetryTimer = null;
    }
  }

  attachListeners() {
    const options = {signal: this.lifecycle.signal};
    const reevaluate = () => this.requestEvaluate();
    const forPlayer = handler => event => {
      if (event.playerType === undefined || event.playerType === PLAYER_TYPES.PLAYER) {
        handler(event);
      }
    };

    window.addEventListener(EVENTS.STRUCT_BUILT, reevaluate, options);
    window.addEventListener(EVENTS.STRUCT_MOVED, event => {
      this.onStructMoved(event);
      reevaluate();
    }, options);
    window.addEventListener(EVENTS.STRUCT_DEFENSE_CHANGED, reevaluate, options);
    window.addEventListener(EVENTS.PLAYER_PLANET_CHANGED, reevaluate, options);
    window.addEventListener(EVENTS.FLEET_CHANGED, forPlayer(reevaluate), options);
    window.addEventListener(EVENTS.STRUCT_COUNT_CHANGED, forPlayer(reevaluate), options);
    window.addEventListener(EVENTS.UNDISCOVERED_ORE_COUNT_CHANGED, forPlayer(reevaluate), options);
    window.addEventListener(EVENTS.PRODUCTION_CHANGED, () => {
      this.recordProduction();
      this.requestEvaluate();
    }, options);
    window.addEventListener(EVENTS.STRUCT_DESTROYED, event => this.onStructDestroyed(event), options);
    window.addEventListener(EVENTS.STRUCT_ATTACK_RESOLVED, event => this.onAttackResolved(event.detail), options);

    globalThis.document?.addEventListener?.('visibilitychange', () => {
      if (globalThis.document.visibilityState === 'visible') {
        this.refreshFactsIfNeeded(false);
      }
    }, options);

    // Ledger messages sent while GRASS or the network was down are not replayed:
    // read the history again, as AlphaRefreshManager re-reads funds.
    for (const name of [EVENTS.GRASS_CONNECTED, 'online']) {
      window.addEventListener(name, () => this.refreshFactsIfNeeded(true), options);
    }

    if (this.grassManager) {
      this.factListener = new ObjectiveFactListener(this.gameState, (fact, at) => this.recordFact(fact, at));
      this.grassManager.registerListener(this.factListener);
    }
  }

  /** Coalesces bursts of game events (a combat exchange sends dozens) into one evaluation. */
  requestEvaluate() {
    if (this.evaluationQueued) {
      return;
    }
    this.evaluationQueued = true;
    this.defer(() => {
      this.evaluationQueued = false;
      if (this.ready) {
        this.evaluate();
      }
    });
  }

  /**
   * Gives every objective whose prerequisites hold and completes every one whose
   * completion holds, repeating until nothing changes.
   *
   * @param {object} [options]
   * @param {boolean} [options.silent] catch-up: no ticker lines, dialogue marked seen
   * @param {object} [options.history] server history for catch-up conditions
   * @return {number} how many objectives changed
   */
  evaluate({silent = false, history = null} = {}) {
    let changes = 0;
    let news = 0;

    for (let pass = 0; pass < 20; pass++) {
      let passChanges = 0;

      for (const definition of OBJECTIVES) {
        if (definition.retired) {
          continue;
        }
        let entry = this.state().o?.[definition.id];

        if (!entry?.a && definition.prerequisites.every(requirement => this.check(requirement, definition, entry, history))) {
          passChanges++;
          if (definition.impliedBy && this.state().s?.[`fact.${definition.impliedBy}`]) {
            this.fillIn(definition);
            continue;
          }
          this.acquire(definition, silent);
          entry = this.state().o?.[definition.id];
          news++;
        }

        if (entry?.a && !entry.c && this.check(definition.completion, definition, entry, history)) {
          this.complete(definition, silent);
          passChanges++;
          news++;
        }
      }

      changes += passChanges;
      if (passChanges === 0) {
        break;
      }
    }

    if (changes > 0) {
      window.dispatchEvent(new ObjectiveStateChangedEvent());
      if (!silent && news > 0) {
        this.tick({iconHTML: '<i class="sui-icon sui-icon-objectives"></i>', text: t('ticker.objectives-updated'), status: true});
      }
      this.refreshFactsIfNeeded(false);
    }
    this.director.refresh();
    return changes;
  }

  /**
   * Fills in an objective silently and already dismissed, because the player is
   * known to have done it before it could be given: the daily steps behind an
   * Alpha Ore mined before those steps had objectives, say.
   *
   * @param {object} definition
   */
  fillIn(definition) {
    this.acquire(definition, true);
    this.complete(definition, true);
    this.store.apply({o: {[definition.id]: {d: this.now()}}});
  }

  check(requirement, definition, entry, history) {
    return check(requirement, {
      state: this.state(),
      gameState: this.gameState,
      entry,
      history,
      objectiveId: definition.id,
    });
  }

  acquire(definition, silent) {
    const now = this.now();
    const entry = {a: now};
    if (definition.context) {
      const context = {};
      for (const [key, source] of Object.entries(definition.context)) {
        const value = CONTEXT_SOURCES[source]?.(this.gameState);
        if (value !== null && value !== undefined) {
          context[key] = value;
        }
      }
      if (Object.keys(context).length > 0) {
        entry.x = context;
      }
    }

    const partial = {o: {[definition.id]: entry}};
    if (silent) {
      partial.s = {[`dlg.${definition.id}.a`]: now};
    }
    this.store.apply(partial);
    this.grant(definition.acquisitionRewards, silent);
  }

  complete(definition, silent) {
    const now = this.now();
    const partial = {o: {[definition.id]: {c: now}}};
    if (silent) {
      partial.s = {[`dlg.${definition.id}.a`]: now, [`dlg.${definition.id}.c`]: now};
    }
    this.store.apply(partial);
    this.grant(definition.completionRewards, silent);
  }

  grant(rewards, silent) {
    for (const reward of rewards) {
      if (reward.kind === 'journal') {
        this.unlockJournalEntry(reward.entry, !silent);
      } else if (reward.kind === 'feature' && !this.state().f?.[reward.feature]) {
        this.store.apply({f: {[reward.feature]: this.now()}});
        if (!silent) {
          this.tick({
            iconHTML: '<i class="sui-icon-sm icon-deploy"></i>',
            text: t('ticker.unlocked-feature').replace('{name}', t(`feature.${reward.feature}`)),
          });
        }
      }
    }
  }

  /**
   * @param {string} fact an OBJECTIVE_FACTS value
   * @param {number} at first time it happened (epoch ms)
   */
  recordFact(fact, at) {
    if (!this.state().s?.[`fact.${fact}`]) {
      this.store.apply({s: {[`fact.${fact}`]: at}});
      this.requestEvaluate();
    }
  }

  /**
   * Notes the daily steps the player's rigs show as done, and any run lost to a
   * missed day. Only a run with a step done can be lost.
   */
  recordProduction() {
    for (const production of this.gameState.production ?? []) {
      const done = production.progress_reset ? 1 : production.getStepsDone();
      for (let step = 1; step <= done; step++) {
        this.recordFact(stepFact(production.category, step), this.now());
      }
      if (production.progress_reset) {
        this.setTrigger(`${production.category.toLowerCase()}-reset`);
      }
    }
  }

  setTrigger(trigger) {
    if (!this.state().s?.[`trigger.${trigger}`]) {
      this.store.apply({s: {[`trigger.${trigger}`]: this.now()}});
      this.requestEvaluate();
    }
  }

  onStructDestroyed(event) {
    if (event.wasCommandShip && event.owner === this.keyPlayer().id) {
      this.setTrigger('cmd-ship-destroyed');
    }
  }

  /**
   * Gives the objective for a Command Ship lost while this page was closed.
   *
   * A ship that is only missing proves nothing: a new player's page can open
   * before their first ship has reached it, and telling them they lost it can't be
   * taken back (triggers are never unset). So the ship must be seen destroyed, or
   * the player's history must show they have had one for a while.
   *
   * @param {AbortController} lifecycle the session the check belongs to
   * @param {?object} facts the player's history, when it has been read already
   * @return {Promise<void>}
   */
  async noticeLostCommandShip(lifecycle, facts = null) {
    const isMissing = () => !!this.keyPlayer().fleet && !this.keyPlayer().isCommandStructAlive?.();
    if (this.state().s?.['trigger.cmd-ship-destroyed'] || !isMissing()) {
      return;
    }

    const shipId = this.keyPlayer().fleet.command_struct;
    const ship = shipId ? this.keyPlayer().structs?.[shipId] : null;
    if (ship?.isDestroyed?.()) {
      this.setTrigger('cmd-ship-destroyed');
      return;
    }
    if (shipId && !ship) {
      // The fleet has a ship that has not loaded.
      return;
    }

    const history = facts ?? await this.readFactsUntilDone(lifecycle);
    const firstShipAt = history?.struct_types?.['Command Ship'];
    // Its age is by the chain's clock, since this device's may be wrong.
    if (this.gameState.currentBlockTime === null) {
      await this.nextBlock(lifecycle);
    }
    if (
      !lifecycle.signal.aborted
      && isMissing()
      && Number.isSafeInteger(firstShipAt)
      && this.gameState.currentBlockTime - firstShipAt > COMMAND_SHIP_LATE_MS
    ) {
      this.setTrigger('cmd-ship-destroyed');
    }
  }

  /**
   * @param {AbortController} lifecycle
   * @return {Promise<void>} never settles once aborted
   */
  nextBlock(lifecycle) {
    return new Promise(resolve => {
      window.addEventListener(EVENTS.BLOCK_HEIGHT_CHANGED, () => resolve(), {once: true, signal: lifecycle.signal});
    });
  }

  /**
   * Notes the player's Command Ship moving, which its battleground alone can't show
   * once a replacement has been deployed (see cmd-ship-moved).
   *
   * @param {StructMovedEvent} event
   */
  onStructMoved(event) {
    const player = this.keyPlayer();
    const entry = this.state().o?.[MOVE_CMD_SHIP];
    if (
      entry?.a
      && !entry.c
      && event.struct?.id
      && event.struct.id === player.fleet?.command_struct
      && event.previousAmbit
      && event.previousAmbit !== event.struct.operating_ambit
    ) {
      this.store.apply({s: {[`signal.${MOVE_CMD_SHIP}`]: this.now()}});
    }
  }

  /**
   * Signal Jamming is the one objective that waits on a live combat event.
   *
   * @param {object} detail struct_attack detail
   */
  onAttackResolved(detail) {
    const player = this.keyPlayer();
    const attacker = player.structs?.[detail?.attackerStructId];
    if (!attacker || attacker.owner !== player.id) {
      return;
    }

    const definition = OBJECTIVES_BY_ID.get('contextual.signal-jamming');
    const entry = this.state().o?.[definition.id];

    for (const shot of detail.eventAttackShotDetail ?? []) {
      if (shot.evaded && shot.evadedCause === STRUCT_UNIT_DEFENSES.SIGNAL_JAMMING) {
        this.setTrigger('jammed');
      }
      if (entry?.a && !entry.c && this.isBallisticHitOnJammer(detail, shot) && !this.state().s?.[`signal.${definition.id}`]) {
        this.store.apply({s: {[`signal.${definition.id}`]: this.now()}});
        this.requestEvaluate();
      }
    }
  }

  isBallisticHitOnJammer(detail, shot) {
    const structTypes = this.gameState.structTypes;
    const attackerType = structTypes?.getStructType(detail.attackerStructType);
    const control = detail.weaponSystem === STRUCT_WEAPON_SYSTEM.SECONDARY_WEAPON
      ? attackerType?.secondary_weapon_control
      : attackerType?.primary_weapon_control;
    const targetType = structTypes?.getStructType(shot.targetStructType);

    return control === STRUCT_WEAPON_CONTROL.UNGUIDED
      && !!targetType?.hasSignalJamming?.()
      && !shot.evaded
      && parseInt(shot.targetHealthAfter, 10) < parseInt(shot.targetHealthBefore, 10);
  }

  /** @return {boolean} whether an objective completed from ledger history is still open */
  needsFacts() {
    const o = this.state().o ?? {};
    return HISTORY_OBJECTIVES.some(definition => o[definition.id]?.a && !o[definition.id]?.c);
  }

  /**
   * Re-reads ledger history for objectives completed while this tab was closed,
   * disconnected, or missed the live message. Only while one of those objectives
   * is open. Reads are coalesced (one in flight, one more if asked meanwhile),
   * failures retry with backoff, and a result is dropped if the session it
   * belongs to has ended.
   *
   * @param {boolean} force skip the once-a-minute limit (start-up, reconnect, retry)
   * @return {Promise<void>}
   */
  refreshFactsIfNeeded(force) {
    if (!this.ready || !this.needsFacts() || (!force && this.now() - this.lastFactsAt < FACTS_REFRESH_MS)) {
      return Promise.resolve();
    }
    if (this.factsRead) {
      this.factsAgain = true;
      return this.factsRead;
    }
    return this.readFacts(this.lifecycle);
  }

  /**
   * @param {AbortController} lifecycle the session the read belongs to
   * @return {Promise<void>}
   */
  readFacts(lifecycle) {
    this.lastFactsAt = this.now();
    const read = (async () => {
      let failed = false;
      try {
        const facts = await this.guildAPI.getObjectiveFacts(this.store.playerId, {signal: lifecycle.signal});
        if (lifecycle.signal.aborted) {
          return;
        }
        this.factsFailures = 0;
        this.recordFacts(facts);
      } catch (error) {
        if (lifecycle.signal.aborted) {
          return;
        }
        failed = true;
        console.debug('[Objectives] history read failed, retrying:', error);
        this.retryFactsLater(lifecycle);
      } finally {
        if (this.lifecycle === lifecycle) {
          this.factsRead = null;
          // After a failure the scheduled retry stands in for any read asked for meanwhile.
          const again = this.factsAgain && !failed;
          this.factsAgain = false;
          if (again) {
            this.refreshFactsIfNeeded(true);
          }
        }
      }
    })();
    this.factsRead = read;
    return read;
  }

  /** @param {AbortController} lifecycle */
  retryFactsLater(lifecycle) {
    if (this.factsRetryTimer !== null) {
      return;
    }
    const delay = FACTS_RETRY_MS[Math.min(this.factsFailures++, FACTS_RETRY_MS.length - 1)];
    this.factsRetryTimer = this.timers.setTimeout(() => {
      this.factsRetryTimer = null;
      if (this.lifecycle === lifecycle) {
        this.refreshFactsIfNeeded(true);
      }
    }, delay);
  }

  recordFacts(facts) {
    const map = {
      [OBJECTIVE_FACTS.MINED]: facts?.mined,
      [OBJECTIVE_FACTS.REFINED]: facts?.refined,
      [OBJECTIVE_FACTS.SEIZED]: facts?.seized,
      [OBJECTIVE_FACTS.REACTOR_INFUSED]: facts?.reactor_infused,
    };
    for (const [fact, at] of Object.entries(map)) {
      if (Number.isSafeInteger(at)) {
        this.recordFact(fact, at);
      }
    }
  }

  /**
   * @param {AbortController} lifecycle the session the read belongs to
   * @return {Promise<?object>} the player's history, or null once the session has ended
   */
  async readFactsUntilDone(lifecycle) {
    for (let attempt = 0; !lifecycle.signal.aborted; attempt++) {
      try {
        const facts = await this.guildAPI.getObjectiveFacts(this.store.playerId, {signal: lifecycle.signal});
        return lifecycle.signal.aborted ? null : facts;
      } catch (error) {
        if (lifecycle.signal.aborted) {
          break;
        }
        console.debug('[Objectives] history read failed, retrying:', error);
        await new Promise(resolve => {
          const timer = this.timers.setTimeout(resolve, FACTS_RETRY_MS[Math.min(attempt, FACTS_RETRY_MS.length - 1)]);
          lifecycle.signal.addEventListener('abort', () => {
            this.timers.clearTimeout(timer);
            resolve();
          }, {once: true});
        });
      }
    }
    return null;
  }

  /**
   * The Objectives Menu hint and the Journal intro play with the first objective's
   * dialogue. A review filled in from history skips that dialogue, so a veteran
   * hears them after the intro instead, as new players would have.
   *
   * @return {object[]} steps not yet seen whose dialogue will not play them
   */
  missedFirstObjectiveLines() {
    const s = this.state().s ?? {};
    const first = 'alpha.deploy-extractor';
    return [
      ...(s[`dlg.${first}.a`] ? [OBJECTIVES_MENU_HINT] : []),
      ...(s[`dlg.${first}.c`] ? JOURNAL_INTRO : []),
    ].filter(step => !s[step.once]);
  }

  /**
   * Once per player: a veteran's review is filled in from their history, silently,
   * so they are not asked to deploy an Extractor (plan 6.8).
   *
   * @param {object} facts GET /api/player/objective-facts
   * @return {{veteran: boolean, completed: number}}
   */
  catchUp(facts) {
    const now = this.now();
    const structTypes = Object.keys(facts?.struct_types ?? {});
    const veteran = structTypes.some(type => type !== 'Command Ship') || Number.isSafeInteger(facts?.mined);

    if (!veteran) {
      this.store.apply({s: {catchup: now}});
      return {veteran: false, completed: 0};
    }

    this.recordFacts(facts);
    // Veterans see the intro but are already "in" the review, and never get the
    // new-player arrival. The Objectives Menu hint and Journal intro still play
    // once (missedFirstObjectiveLines).
    this.store.apply({s: {
      'trigger.intro': now,
      arrival: now,
    }});

    const completedIds = () => Object.entries(this.state().o ?? {}).filter(([, entry]) => entry.c).map(([id]) => id);
    const before = new Set(completedIds());
    this.evaluate({silent: true, history: facts});
    const filledIn = completedIds().filter(id => !before.has(id));
    const completed = filledIn.length;

    // Filled in from history, not earned now: keep them out of the panel (the
    // Journal's Performance Review list still shows them).
    if (filledIn.length > 0) {
      this.store.apply({o: Object.fromEntries(filledIn.map(id => [id, {d: now}]))});
    }

    // Anyone who has deployed beyond the CMD Ship keeps the Field Generator (plan D17).
    if (!this.state().f?.['deploy.field-generator']) {
      this.store.apply({f: {'deploy.field-generator': now}});
    }
    this.store.apply({s: {catchup: now}});
    this.tick({iconHTML: '<i class="sui-icon sui-icon-objectives"></i>', text: t('ticker.objectives-updated'), status: true});

    return {veteran: true, completed};
  }

  state() {
    return this.store.getState();
  }

  keyPlayer() {
    return this.gameState.keyPlayers[PLAYER_TYPES.PLAYER];
  }
}
