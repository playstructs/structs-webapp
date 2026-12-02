import {DTest, DTestSuite} from "../framework/DTestFramework";
import {OBJECTIVE_FACTS, ObjectiveFactListener} from "../grass_listeners/ObjectiveFactListener";
import {PLAYER_TYPES} from "../constants/PlayerTypes";

/**
 * Payloads shaped like structs-pg's INVENTORY_NOTIFY (ledger row plus routing
 * metadata), taken from real rows on 2026-12-01 with addresses shortened.
 */
function ledgerMessage(overrides) {
  return {
    subject: 'structs.inventory.ore.0-1.1-101.structs1player',
    id: 2495156,
    time: '2026-12-01T22:45:09.707766+00:00',
    address: 'structs1player',
    player_id: '1-101',
    chain_id: 'structstestnet-111',
    counterparty: null,
    ...overrides,
  };
}

function listenerFor(playerId) {
  const seen = [];
  const gameState = {keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: playerId}}};
  const listener = new ObjectiveFactListener(gameState, (fact, at) => seen.push([fact, at]));
  return {listener, seen};
}

export class ObjectiveFactListenerTest extends DTestSuite {

  constructor() {
    super('ObjectiveFactListenerTest');
  }

  recognisesEachFactTest = new DTest('recognisesEachFactTest', function(params) {
    this.assertEquals(ObjectiveFactListener.factFor(ledgerMessage(params.row)), params.expected);
  }, () => [
    {row: {category: 'mined', action: 'mined', direction: 'credit', denom: 'ore'}, expected: OBJECTIVE_FACTS.MINED},
    {row: {category: 'refined', action: 'refined', direction: 'credit', denom: 'ualpha'}, expected: OBJECTIVE_FACTS.REFINED},
    // The ore side of a refine is a debit and proves nothing on its own.
    {row: {category: 'refined', action: 'refined', direction: 'debit', denom: 'ore'}, expected: null},
    {row: {category: 'seized', action: 'seized', direction: 'credit', denom: 'ore'}, expected: OBJECTIVE_FACTS.SEIZED},
    // The victim's side of a raid.
    {row: {category: 'forfeited', action: 'forfeited', direction: 'debit', denom: 'ore'}, expected: null},
    {
      row: {category: 'infused', action: 'infused', direction: 'debit', denom: 'ualpha', counterparty: 'structsvaloper1ch8p2'},
      expected: OBJECTIVE_FACTS.REACTOR_INFUSED,
    },
    // Field Generator infusions name the struct, not a validator.
    {row: {category: 'infused', action: 'infused', direction: 'debit', denom: 'ualpha', counterparty: '5-1204'}, expected: null},
    // The infused-balance credit row of the same reactor infusion.
    {
      row: {category: 'infused', action: 'infused', direction: 'credit', denom: 'ualpha.infused', counterparty: 'structsvaloper1ch8p2'},
      expected: null,
    },
    {row: {category: 'sent', action: 'sent', direction: 'debit', denom: 'ualpha'}, expected: null},
  ]);

  reportsOnlyThePlayersOwnRowsTest = new DTest('reportsOnlyThePlayersOwnRowsTest', function() {
    const {listener, seen} = listenerFor('1-101');

    listener.handler(ledgerMessage({category: 'mined', direction: 'credit', denom: 'ore', player_id: '1-999'}));
    listener.handler(ledgerMessage({category: 'mined', direction: 'credit', denom: 'ore'}));

    this.assertEquals(seen.length, 1);
    this.assertEquals(seen[0][0], OBJECTIVE_FACTS.MINED);
    this.assertEquals(seen[0][1], Date.parse('2026-12-01T22:45:09.707Z'));
  });

  ignoresOtherSubjectsTest = new DTest('ignoresOtherSubjectsTest', function() {
    const {listener, seen} = listenerFor('1-101');

    listener.handler({subject: 'structs.grid.player.1-101.1-101', category: 'ore', player_id: '1-101'});
    listener.handler({subject: 'structs.planet.2-1.1-101', category: 'mined', direction: 'credit', player_id: '1-101'});
    listener.handler({category: 'mined'});

    this.assertEquals(seen.length, 0);
  });

  nothingBeforeLoginTest = new DTest('nothingBeforeLoginTest', function() {
    const {listener, seen} = listenerFor(null);

    listener.handler(ledgerMessage({category: 'mined', direction: 'credit', denom: 'ore', player_id: null}));

    this.assertEquals(seen.length, 0);
  });
}
