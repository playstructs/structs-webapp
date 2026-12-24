import {emptyDocument, encode, merge, sanitize} from "./ObjectiveStateMerge";

/**
 * Holds the player's Performance Review state and keeps it in step with other
 * tabs (through localStorage) and other devices (through the guild API).
 *
 * Every change is a partial document merged in, never an edit: the merge only
 * keeps earliest timestamps, so applying, pulling and pushing can happen in any
 * order. Writes are coalesced into one PUT a couple of seconds after a burst.
 */
export class ObjectiveStateStore {

  static PUSH_DELAY_MS = 2000;

  /** A tab that becomes visible pulls again if its last pull is older than this. */
  static PULL_AFTER_MS = 60000;

  /** Waits between failed pulls or pushes; the last one repeats. */
  static RETRY_DELAYS_MS = [5000, 15000, 60000, 300000];

  static STORAGE_PREFIX = 'objectiveState:';

  static API_PATH = '/api/player/objective-state';

  /**
   * @param {object} deps
   * @param {GuildAPI} deps.guildAPI
   * @param {Storage} [deps.storage]
   * @param {function(): number} [deps.now]
   * @param {{setTimeout: Function, clearTimeout: Function}} [deps.timers]
   * @param {EventTarget|null} [deps.win] receives storage and pagehide listeners
   * @param {Document|null} [deps.doc] receives visibilitychange listeners
   * @param {Function|null} [deps.fetchFn] used for the keepalive write on pagehide
   */
  constructor({
    guildAPI,
    storage = globalThis.localStorage,
    now = () => Date.now(),
    timers = {setTimeout: (...args) => setTimeout(...args), clearTimeout: (id) => clearTimeout(id)},
    win = globalThis.window ?? null,
    doc = globalThis.document ?? null,
    fetchFn = globalThis.fetch?.bind(globalThis) ?? null,
  }) {
    this.guildAPI = guildAPI;
    this.storage = storage;
    this.now = now;
    this.timers = timers;
    this.win = win;
    this.doc = doc;
    this.fetchFn = fetchFn;

    this.playerId = null;
    this.state = emptyDocument();
    this.loaded = false;
    this.dirty = false;
    this.version = 0;
    this.lastPullAt = 0;
    this.pushTimer = null;
    this.pushing = null;
    this.pushFailures = 0;
    this.listeners = new Set();
    this.lifecycle = null;
  }

  /**
   * Loads the local copy and resolves once the server copy has been merged in,
   * retrying until it has. Nothing should act on the state before then, or a
   * device that briefly cannot reach the server would replay the whole review.
   *
   * @param {string} playerId
   * @return {Promise<void>}
   */
  async start(playerId) {
    this.stop();
    const lifecycle = new AbortController();
    this.playerId = playerId;
    this.lifecycle = lifecycle;
    this.state = emptyDocument();
    this.loaded = false;

    const local = this.readLocal();
    this.state = merge(this.state, local.state);
    this.dirty = local.dirty;

    this.attachListeners();

    for (let attempt = 0; !lifecycle.signal.aborted; attempt++) {
      try {
        await this.pull(lifecycle);
        // Stopped or restarted for another player while the request was out.
        if (lifecycle.signal.aborted) {
          return;
        }
        this.loaded = true;
        if (this.dirty) {
          this.schedulePush(0);
        }
        return;
      } catch (error) {
        if (lifecycle.signal.aborted) {
          return;
        }
        console.debug('[Objectives] state pull failed, retrying:', error);
        await this.wait(this.retryDelay(attempt), lifecycle);
      }
    }
  }

  /** Ends the session: requests still out are cancelled and their results dropped. */
  stop() {
    this.lifecycle?.abort();
    this.lifecycle = null;
    this.pushing = null;
    if (this.pushTimer !== null) {
      this.timers.clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
  }

  /**
   * @param {?AbortController} lifecycle
   * @return {boolean} whether the session a request was made in is still this store's
   */
  current(lifecycle) {
    return !!lifecycle && lifecycle === this.lifecycle && !lifecycle.signal.aborted;
  }

  /** @return {boolean} true once the server copy has been merged in this session */
  isLoaded() {
    return this.loaded;
  }

  /** @return {object} the current document; treat it as read-only */
  getState() {
    return this.state;
  }

  /**
   * @param {function(object, string): void} listener called with the state and
   *   'local' (this tab changed it) or 'remote' (another tab or device did)
   * @return {function(): void} unsubscribe
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Merges a partial document in, saves it locally, and schedules a push.
   *
   * @param {object} partial e.g. {o: {'alpha.deploy-extractor': {a: 1764600000000}}}
   * @return {boolean} whether anything changed
   */
  apply(partial) {
    const merged = merge(this.state, sanitize({...emptyDocument(), ...partial, e: this.state.e}, this.now()));
    if (encode(merged) === encode(this.state)) {
      return false;
    }

    this.state = merged;
    this.version++;
    this.dirty = true;
    this.writeLocal();
    this.schedulePush(ObjectiveStateStore.PUSH_DELAY_MS);
    this.notify('local');
    return true;
  }

  /**
   * Pulls the server copy and merges it in.
   *
   * @return {Promise<void>}
   */
  async pull(lifecycle = this.lifecycle) {
    const data = await this.guildAPI.getObjectiveState(this.playerId, {signal: lifecycle?.signal});
    // A copy fetched for an ended session (another player since) is never merged.
    if (!this.current(lifecycle)) {
      return;
    }
    this.lastPullAt = this.now();
    this.mergeIn(sanitize(data.state, this.now()), true);
  }

  /** @return {Promise<void>} */
  async push() {
    if (this.pushing) {
      return this.pushing;
    }

    const lifecycle = this.lifecycle;
    if (!this.current(lifecycle)) {
      return Promise.resolve();
    }
    const sentVersion = this.version;
    const pushing = (async () => {
      try {
        const data = await this.guildAPI.putObjectiveState(this.playerId, this.state, {signal: lifecycle.signal});
        if (!this.current(lifecycle)) {
          return;
        }
        this.pushFailures = 0;
        this.mergeIn(sanitize(data.state, this.now()), sentVersion === this.version);
      } catch (error) {
        if (!this.current(lifecycle)) {
          return;
        }
        console.debug('[Objectives] state push failed, retrying:', error);
        this.schedulePush(this.retryDelay(this.pushFailures++));
      } finally {
        if (this.pushing === pushing) {
          this.pushing = null;
        }
      }
    })();
    this.pushing = pushing;

    return pushing;
  }

  /**
   * @param {object} incoming a sanitised document from the server or another tab
   * @param {boolean} fromServer whether incoming is the server's copy, so that
   *   matching it means nothing is left to send
   */
  mergeIn(incoming, fromServer) {
    const before = encode(this.state);
    const merged = merge(this.state, incoming);
    const changed = encode(merged) !== before;

    this.state = merged;
    if (fromServer) {
      this.dirty = encode(merged) !== encode(incoming);
    }
    if (changed) {
      this.version++;
    }
    this.writeLocal();
    if (this.dirty && this.loaded) {
      this.schedulePush(ObjectiveStateStore.PUSH_DELAY_MS);
    }
    if (changed) {
      this.notify('remote');
    }
  }

  schedulePush(delayMs) {
    if (this.pushTimer !== null) {
      this.timers.clearTimeout(this.pushTimer);
    }
    this.pushTimer = this.timers.setTimeout(() => {
      this.pushTimer = null;
      if (this.loaded && this.dirty) {
        this.push();
      }
    }, delayMs);
  }

  storageKey() {
    return `${ObjectiveStateStore.STORAGE_PREFIX}${this.playerId}`;
  }

  /** @return {{state: object, dirty: boolean}} */
  /**
   * The copy this browser saved for a player, read without starting the store.
   *
   * @param {?string} playerId
   * @return {object}
   */
  peekLocal(playerId) {
    if (!playerId) {
      return emptyDocument();
    }
    try {
      const saved = JSON.parse(this.storage?.getItem(`${ObjectiveStateStore.STORAGE_PREFIX}${playerId}`) ?? 'null');
      return sanitize(saved?.state, this.now());
    } catch (error) {
      return emptyDocument();
    }
  }

  readLocal() {
    try {
      const saved = JSON.parse(this.storage?.getItem(this.storageKey()) ?? 'null');
      return {state: sanitize(saved?.state, this.now()), dirty: saved?.dirty === true};
    } catch (error) {
      return {state: emptyDocument(), dirty: false};
    }
  }

  /**
   * Reads what other tabs saved and merges before writing, so tabs never
   * overwrite each other's progress.
   *
   * The saved dirty flag is taken over only when the saved copy brought in
   * something this tab lacked: that is another tab's change, which may not have
   * reached the server. Anything this tab already had is covered by its own
   * flag, so the flag clears once the server has everything.
   */
  writeLocal() {
    // Without a player there is no key to save under; nothing is written.
    if (!this.storage || !this.playerId) {
      return;
    }
    const local = this.readLocal();
    const before = encode(this.state);
    this.state = merge(this.state, local.state);
    if (local.dirty && encode(this.state) !== before) {
      this.dirty = true;
    }
    try {
      this.storage.setItem(this.storageKey(), JSON.stringify({state: this.state, dirty: this.dirty}));
    } catch (error) {
      console.debug('[Objectives] could not save state locally:', error);
    }
  }

  attachListeners() {
    const signal = this.lifecycle.signal;

    this.win?.addEventListener?.('storage', (event) => {
      if (event.key !== this.storageKey() || !event.newValue) {
        return;
      }
      try {
        const saved = JSON.parse(event.newValue);
        const incoming = sanitize(saved?.state, this.now());
        const before = encode(this.state);
        this.state = merge(this.state, incoming);
        if (encode(this.state) !== before) {
          this.version++;
          this.notify('remote');
        }
      } catch (error) {
        console.debug('[Objectives] ignoring unreadable state from another tab:', error);
      }
    }, {signal});

    this.doc?.addEventListener?.('visibilitychange', () => {
      if (
        this.doc.visibilityState === 'visible'
        && this.loaded
        && this.now() - this.lastPullAt > ObjectiveStateStore.PULL_AFTER_MS
      ) {
        this.pull(this.lifecycle).catch((error) => console.debug('[Objectives] state pull failed:', error));
      }
    }, {signal});

    this.win?.addEventListener?.('pagehide', () => this.flushOnExit(), {signal});
  }

  /** Best effort: the page is going away, so send unsent changes without waiting. */
  flushOnExit() {
    if (!this.dirty || !this.fetchFn) {
      return;
    }
    try {
      this.fetchFn(`${ObjectiveStateStore.API_PATH}?player_id=${this.playerId}`, {
        method: 'PUT',
        keepalive: true,
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({state: this.state}),
      }).catch(() => {});
    } catch (error) {
      // Nothing to do: the next session pushes from the local copy.
    }
  }

  notify(source) {
    for (const listener of this.listeners) {
      listener(this.state, source);
    }
  }

  retryDelay(attempt) {
    const delays = ObjectiveStateStore.RETRY_DELAYS_MS;
    return delays[Math.min(attempt, delays.length - 1)];
  }

  wait(delayMs, lifecycle = this.lifecycle) {
    return new Promise((resolve) => {
      const id = this.timers.setTimeout(resolve, delayMs);
      lifecycle?.signal.addEventListener('abort', () => {
        this.timers.clearTimeout(id);
        resolve();
      }, {once: true});
    });
  }
}
