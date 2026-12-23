import {sha256} from "js-sha256";
import {uint64} from "./ExactInteger";

const PROOF_VERSION = 'structs/fleet-depot-sell/v1';

/** Expected hashes for one sale, by ship type. */
const WORK_BY_TYPE = Object.freeze({
  3: 600000000n, 5: 600000000n, 9: 600000000n,
  4: 1200000000n, 6: 1200000000n, 7: 1200000000n, 8: 1200000000n, 10: 1200000000n, 13: 1200000000n,
  2: 2400000000n, 11: 2400000000n, 12: 2400000000n,
});

const bigEndian = (value, size) => value.toString(16).padStart(size * 2, '0');

/**
 * structsd DepotChallenge: binds a sale proof to the chain, seller, ship and
 * reference block. It does not bind the depot or the price.
 *
 * @param {string} chainId
 * @param {{playerId: string, structId: string, typeId: string, referenceHeight: string, work: string, header: string}} sale
 * @return {string} the challenge, as lowercase hex
 */
export function depotSaleChallenge(chainId, sale) {
  if (!/^[0-9a-f]{64}$/.test(sale.header) || uint64(sale.referenceHeight) === 0n) {
    throw new Error('Invalid sale reference block');
  }
  const encoder = new TextEncoder();
  const text = value => [...encoder.encode(value)].map(byte => bigEndian(byte, 1)).join('');
  const field = value => bigEndian(encoder.encode(value).length, 2) + text(value);
  const input = text(PROOF_VERSION)
    + [chainId, sale.playerId, sale.structId].map(field).join('')
    + [sale.typeId, sale.referenceHeight, sale.work].map(value => bigEndian(uint64(value), 8)).join('')
    + sale.header;
  return sha256(input.match(/../g).map(byte => parseInt(byte, 16)));
}

/**
 * Refuses work that is not this player's sale of this ship on this chain, so
 * minutes of hashing are never spent on a proof the chain would reject.
 *
 * @param {string} chainId
 * @param {string} playerId
 * @param {string} structId
 * @param {QueryFleetDepotSellWorkResponse} work
 */
export function verifyDepotSaleWork(chainId, playerId, structId, work) {
  if (work.version !== PROOF_VERSION || work.playerId !== playerId || work.structId !== structId
      || uint64(work.work) !== WORK_BY_TYPE[work.typeId]
      || uint64(work.limit) !== (2n ** 64n - 1n) / uint64(work.work)
      || work.challenge !== depotSaleChallenge(chainId, work)) {
    throw new Error('Invalid Fleet Depot sale work');
  }
  if (work.blockedReason) throw new Error(`This ship cannot be sold: ${work.blockedReason}`);
}
