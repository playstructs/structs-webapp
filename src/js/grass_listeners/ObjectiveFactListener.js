import {AbstractGrassListener} from "../framework/AbstractGrassListener";
import {PLAYER_TYPES} from "../constants/PlayerTypes";

/** Ledger facts the Performance Review completes objectives from. */
export const OBJECTIVE_FACTS = {
  MINED: 'mined',
  REFINED: 'refined',
  SEIZED: 'seized',
  REACTOR_INFUSED: 'reactor-infused',
};

/**
 * Reactor infusions are staking delegations, so their ledger counterparty is the
 * validator; Field Generator infusions name the struct (5-…) instead.
 */
const REACTOR_COUNTERPARTY_PREFIX = 'structsvaloper';

/**
 * Watches the ledger rows structs-pg broadcasts on structs.inventory.* (category =
 * ledger action) for the player's first mine, refine, raid seizure and reactor
 * infusion. Every device the player has open receives these, whichever device,
 * agent or CLI did the work.
 *
 * The objectives engine registers it while it still needs any of these facts.
 */
export class ObjectiveFactListener extends AbstractGrassListener {

  static NAME = 'OBJECTIVE_FACTS';

  /**
   * @param {GameState} gameState
   * @param {function(string, number): void} onFact called with an OBJECTIVE_FACTS
   *   value and the ledger row's time in epoch ms
   */
  constructor(gameState, onFact) {
    super(ObjectiveFactListener.NAME);
    this.gameState = gameState;
    this.onFact = onFact;
  }

  handler(messageData) {
    const subject = messageData?.subject;
    if (typeof subject !== 'string' || !subject.startsWith('structs.inventory.')) {
      return;
    }

    const playerId = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id;
    if (!playerId || messageData.player_id !== playerId) {
      return;
    }

    const fact = ObjectiveFactListener.factFor(messageData);
    if (fact) {
      this.onFact(fact, ObjectiveFactListener.timeOf(messageData));
    }
  }

  /**
   * @param {object} row a ledger notification (ledger columns plus routing metadata)
   * @return {?string} the OBJECTIVE_FACTS value it proves, if any
   */
  static factFor(row) {
    const action = row.category ?? row.action;

    if (action === 'mined' && row.direction === 'credit') {
      return OBJECTIVE_FACTS.MINED;
    }
    if (action === 'refined' && row.direction === 'credit' && row.denom === 'ualpha') {
      return OBJECTIVE_FACTS.REFINED;
    }
    if (action === 'seized' && row.direction === 'credit') {
      return OBJECTIVE_FACTS.SEIZED;
    }
    if (
      action === 'infused'
      && row.direction === 'debit'
      && row.denom === 'ualpha'
      && typeof row.counterparty === 'string'
      && row.counterparty.startsWith(REACTOR_COUNTERPARTY_PREFIX)
    ) {
      return OBJECTIVE_FACTS.REACTOR_INFUSED;
    }
    return null;
  }

  /**
   * @param {object} row
   * @return {number} the row's time in epoch ms, or now if it has none
   */
  static timeOf(row) {
    const parsed = Date.parse(row.time ?? '');
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
}
