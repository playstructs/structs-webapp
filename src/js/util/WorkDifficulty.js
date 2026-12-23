import {sha256} from "js-sha256";
import {uint64} from "./ExactInteger";

const MAX_UINT64 = 2n ** 64n - 1n;

/** structsd OpeningBits: build and raid proofs are refused while they would need more. */
export const OPENING_BITS = 31;

/** Bits required once a build or raid is at least as old as its range. */
const FLOOR_BITS = 4;

/** Work rows may carry small values as JSON numbers; those are exact when safe. */
export function workUint64(value) {
  if (typeof value === 'bigint') return uint64(String(value));
  return uint64(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : value);
}

/**
 * @param {string|number|bigint} work expected hashes per proof
 * @return {bigint} the highest score that still passes, or 0 when nothing does
 */
export function scoreLimit(work) {
  const expected = workUint64(work);
  return expected === 0n ? 0n : MAX_UINT64 / expected;
}

/**
 * structsd TimedTarget: 256 less the largest k with range^k <= age^252.
 *
 * @param {bigint} age blocks since the opening
 * @param {bigint} range
 * @return {number} required leading bits; 256 when the job cannot be priced yet
 */
export function requiredBits(age, range) {
  if (age < 2n || range < 2n) return 256;
  if (age >= range) return FLOOR_BITS;
  const ceiling = age ** 252n;
  let low = 0, high = 252;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (range ** BigInt(middle) <= ceiling) low = middle;
    else high = middle;
  }
  return 256 - low;
}

/**
 * @param {string|number|bigint} start opening height
 * @param {string|number|bigint} range
 * @param {string|number} height
 * @return {{bits: number, work: bigint, limit: bigint}} zero work and limit until the job opens
 */
export function timedTarget(start, range, height) {
  const opened = workUint64(start), current = workUint64(height);
  const bits = opened === 0n || current < opened ? 256 : requiredBits(current - opened, workUint64(range));
  const work = bits <= OPENING_BITS ? 1n << BigInt(bits) : 0n;
  return {bits, work, limit: scoreLimit(work)};
}

/**
 * structsd FirstLegalHeight: the first height whose target is within the
 * opening gate.
 *
 * @param {string|number|bigint} start opening height
 * @param {string|number|bigint} range
 * @return {bigint} 0 when the job can never open
 */
export function firstLegalHeight(start, range) {
  const opened = workUint64(start), base = workUint64(range);
  if (opened === 0n || base < 2n) return 0n;
  const threshold = base ** BigInt(256 - OPENING_BITS);
  let low = 1n, high = base;
  while (low + 1n < high) {
    const middle = (low + high) / 2n;
    if (middle ** 252n >= threshold) high = middle;
    else low = middle;
  }
  return opened + high <= MAX_UINT64 ? opened + high : 0n;
}

/**
 * structsd RaidRange: what a displayed planetary shield is worth to a raid.
 *
 * @param {string|number} displayed
 * @return {bigint} 0 when the shield is below the base and no job can open
 */
export function raidRange(displayed) {
  const shield = workUint64(displayed);
  if (shield < 25n) return 0n;
  const band = shield - 25n < 200n ? shield - 25n : 200n;
  return shield - band + 75n * band / 100n;
}

/**
 * @param {string} challenge 64 lowercase hex characters
 * @param {string} nonce canonical decimal uint64
 * @return {string} the proof, as lowercase hex
 */
export function workProof(challenge, nonce) {
  if (!/^[0-9a-f]{64}$/.test(challenge)) throw new Error('Invalid work challenge');
  const input = challenge + uint64(nonce).toString(16).padStart(16, '0');
  return sha256(input.match(/../g).map(byte => parseInt(byte, 16)));
}

/**
 * @param {string} proof
 * @return {bigint} the first eight digest bytes, compared against a score limit
 */
export function proofScore(proof) {
  if (typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof)) throw new Error('Invalid work proof');
  return BigInt(`0x${proof.slice(0, 16)}`);
}
