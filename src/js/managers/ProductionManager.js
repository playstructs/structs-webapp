import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ProductionChangedEvent} from "../events/ProductionChangedEvent";

/** Blocks between routine reads, about a minute. Events prompt all the others. */
const REFRESH_BLOCKS = 10;

/**
 * Keeps gameState.production in step with the player's extractor and refinery.
 */
export class ProductionManager {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {StructManager} structManager
   */
  constructor(gameState, guildAPI, structManager) {
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.structManager = structManager;
    this.session = null;
  }

  start() {
    this.stop();
    const ownerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
    if (!ownerId || this.gameState.persistenceEnabled === false) return;
    const session = {
      ownerId,
      controller: new AbortController(),
      running: null,
      /** Reads from before this height may miss what prompted them. */
      neededHeight: 0n,
      readHeight: 0n,
    };
    this.session = session;
    const options = {signal: session.controller.signal};
    for (const name of [EVENTS.TASK_CMD_RECONCILE, EVENTS.GRASS_CONNECTED, 'focus', 'online']) {
      window.addEventListener(name, () => this.request(), options);
    }
    window.addEventListener(EVENTS.BLOCK_HEIGHT_CHANGED, () => {
      if (this.isStale(session)) this.read(session);
    }, options);
    this.request();
  }

  stop() {
    this.session?.controller.abort();
    this.session = null;
    this.gameState.production = [];
  }

  /**
   * @param {object} session
   * @return {boolean} whether the session still belongs to the signed-in player
   */
  isCurrent(session) {
    return this.session === session
      && session.ownerId === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id
      && this.gameState.isSessionCurrent?.() !== false;
  }

  /**
   * @param {object} session
   * @return {boolean}
   */
  isStale(session) {
    return session.readHeight < session.neededHeight
      || BigInt(this.gameState.currentBlockHeight) >= session.readHeight + BigInt(REFRESH_BLOCKS)
      || this.gameState.production.some(production => Date.now() >= production.getResetTime());
  }

  /**
   * Asks for progress as of the current block. An indexer that is still behind
   * it is asked again on the next block.
   *
   * @return {Promise<void>}
   */
  request() {
    const session = this.session;
    if (!session) return Promise.resolve();
    session.neededHeight = BigInt(this.gameState.currentBlockHeight);
    return this.read(session);
  }

  /**
   * @param {object} session
   * @return {Promise<void>}
   */
  read(session) {
    if (!this.isCurrent(session)) return Promise.resolve();
    session.running ??= this.guildAPI.getProductionByPlayerId(session.ownerId)
      .then(production => {
        const height = BigInt(production.snapshot_meta.height);
        if (!this.isCurrent(session) || height < session.readHeight) return;
        session.readHeight = height;
        const previous = this.gameState.production;
        this.gameState.production = production;
        window.dispatchEvent(new ProductionChangedEvent());
        this.refreshLapsedRigs(session, previous);
      })
      .catch(error => console.debug('[Production] progress unavailable:', error))
      .finally(() => {
        session.running = null;
      });
    return session.running;
  }

  /**
   * Rigs go offline at the Daily Reset without an event. Re-reads any of the
   * player's still marked online, along with their power use, and on a new day
   * every other player's on the maps too.
   *
   * @param {object} session
   * @param {Production[]} previous
   */
  refreshLapsedRigs(session, previous) {
    // An activation newer than this read is not a lapse.
    if (session.readHeight < session.neededHeight) return;
    const production = this.gameState.production;
    const lapsed = new Set(production
      .filter(item => !item.online && this.structManager.getStructById(item.struct_id)?.isOnline())
      .map(item => item.struct_id));
    const refreshPower = lapsed.size > 0;

    if (previous.some(old => production.some(item => item.getResetTime() > old.getResetTime()))) {
      for (const [playerType, keyPlayer] of Object.entries(this.gameState.keyPlayers)) {
        if (playerType === PLAYER_TYPES.PLAYER) continue;
        for (const struct of Object.values(keyPlayer.structs ?? {})) {
          if (struct.isOnline() && this.structManager.isOreRig(struct)) lapsed.add(struct.id);
        }
      }
    }

    const owners = Object.values(this.gameState.keyPlayers);
    for (const structId of lapsed) {
      const mapType = owners.find(owner => owner.structs?.[structId])?.planetMapType;
      if (!mapType) continue;
      this.structManager.refreshStruct(structId, mapType, false, false)
        .catch(error => console.debug('[Production] struct unavailable:', error));
    }
    if (refreshPower) {
      this.guildAPI.getPlayer(session.ownerId)
        .then(player => {
          if (this.isCurrent(session)) this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].setStructsLoad(player.structs_load);
        })
        .catch(error => console.debug('[Production] power use unavailable:', error));
    }
  }
}
