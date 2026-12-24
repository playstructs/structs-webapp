import {EVENTS} from "../constants/Events";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {ProductionChangedEvent} from "../events/ProductionChangedEvent";

/** Blocks between routine reads, about a minute. Events prompt all the others. */
const REFRESH_BLOCKS = 40;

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
      /** Whether the player's power use still counts rigs that have lapsed. */
      isLoadStale: false,
      readingLoad: false,
    };
    this.session = session;
    const options = {signal: session.controller.signal};
    for (const name of [EVENTS.TASK_CMD_RECONCILE, EVENTS.GRASS_CONNECTED, 'focus', 'online']) {
      window.addEventListener(name, () => this.request(), options);
    }
    window.addEventListener(EVENTS.STRUCT_BUILT, event => {
      // The build can be reported ahead of its block, so read past this one too.
      if (event.struct.owner === ownerId && this.structManager.isOreRig(event.struct)) this.request(1);
    }, options);
    window.addEventListener(EVENTS.BLOCK_HEIGHT_CHANGED, () => {
      if (this.isStale(session)) {
        this.read(session);
      } else if (session.isLoadStale) {
        this.refreshLoad(session);
      }
    }, options);
    window.addEventListener(EVENTS.DAILY_RESET, () => {
      this.structManager.refreshOthersOreRigs();
      session.isLoadStale = true;
      this.request();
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
      || this.gameState.production.some(production => this.gameState.currentBlockTime >= production.getResetTime());
  }

  /**
   * Asks for progress as of the current block. An indexer that is still behind
   * it is asked again on the next block.
   *
   * @param {number} [blocksAhead] how far past the current block to keep asking
   * @return {Promise<void>}
   */
  request(blocksAhead = 0) {
    const session = this.session;
    if (!session) return Promise.resolve();
    session.neededHeight = BigInt(this.gameState.currentBlockHeight) + BigInt(blocksAhead);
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
        this.gameState.production = production;
        window.dispatchEvent(new ProductionChangedEvent());
        this.refreshLapsedRigs(session);
      })
      .catch(error => console.debug('[Production] progress unavailable:', error))
      .finally(() => {
        session.running = null;
      });
    return session.running;
  }

  /**
   * Rigs go offline at the Daily Reset without an event. Re-reads any of the
   * player's still marked online, along with their power use.
   *
   * @param {object} session
   */
  refreshLapsedRigs(session) {
    // An activation newer than this read is not a lapse.
    if (session.readHeight < session.neededHeight) return;
    const production = this.gameState.production;
    const lapsed = new Set(production
      .filter(item => !item.online && this.structManager.getStructById(item.struct_id)?.isOnline())
      .map(item => item.struct_id));

    const owners = Object.values(this.gameState.keyPlayers);
    for (const structId of lapsed) {
      const mapType = owners.find(owner => owner.structs?.[structId])?.planetMapType;
      if (!mapType) continue;
      this.structManager.refreshStruct(structId, mapType, false, false)
        .catch(error => console.debug('[Production] struct unavailable:', error));
    }
    session.isLoadStale ||= lapsed.size > 0;
    if (session.isLoadStale) this.refreshLoad(session);
  }

  /**
   * The chain only takes lapsed rigs off the player's power use when it next
   * changes, so until then no message corrects it. Asked again on each block
   * until it is answered, since a stale one greys out the switches.
   *
   * @param {object} session
   */
  refreshLoad(session) {
    if (session.readingLoad) return;
    session.readingLoad = true;
    const keyPlayer = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER];
    const loadBefore = keyPlayer.player?.structs_load;
    this.guildAPI.getPlayer(session.ownerId)
      .then(player => {
        if (!this.isCurrent(session)) return;
        // A change that arrived meanwhile is newer, and has no lapsed rigs in it.
        if (keyPlayer.player?.structs_load === loadBefore) keyPlayer.setStructsLoad(player.structs_load);
        session.isLoadStale = false;
      })
      .catch(error => console.debug('[Production] power use unavailable:', error))
      .finally(() => {
        session.readingLoad = false;
      });
  }
}
