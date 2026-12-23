import {TASK} from "../constants/TaskConstants";
import {OPENING_BITS, raidRange} from "./WorkDifficulty";

/**
 * Display-only counterpart to WorkDifficulty.requiredBits, which decides what
 * the chain accepts. Rounding can differ by one block.
 *
 * @param {number} age blocks since the opening
 * @param {number} range
 * @return {number}
 */
export function estimatedBits(age, range) {
  if (age < 2 || range < 2) return 256;
  if (age >= range) return 4;
  return 256 - Math.floor(252 * Math.log(age) / Math.log(range));
}

/**
 * Blocks until a build or raid is expected to have a proof. The worker keeps
 * its best score, so every hash counts towards the target of a later block.
 *
 * @param {number} range
 * @param {number} age blocks since the opening
 * @param {number} hashesPerBlock
 * @param {number} hashesDone
 * @return {number}
 */
export function estimateBlocksToSolve(range, age, hashesPerBlock, hashesDone = 0) {
  let hashes = hashesDone;
  for (let ahead = 0; ahead < TASK.MAX_BLOCKS_WHEN_ESTIMATING; ahead++) {
    const bits = estimatedBits(age + ahead, range);
    if (bits <= OPENING_BITS && hashes >= 2 ** bits) return ahead;
    if (bits <= TASK.HASH_AHEAD_BITS) hashes += hashesPerBlock;
  }
  return TASK.MAX_BLOCKS_WHEN_ESTIMATING;
}

export class DifficultyEstimator {

  /**
   * Blocks from opening until even a very slow raider or builder has a proof.
   *
   * @param {number} range
   * @return {number}
   */
  getTotalBlocksNeeded(range) {
    return estimateBlocksToSolve(range, 0, TASK.ESTIMATED_BLOCK_TIME);
  }

  /**
   * @param {number} range
   * @return {number} milliseconds
   */
  getBuildTimeEstimate(range) {
    return this.getTotalBlocksNeeded(range) * TASK.ESTIMATED_BLOCK_TIME;
  }

  /**
   * Estimate the time remaining before the shield breaks.
   *
   * @param {number|null} planetaryShield displayed shield strength, once known
   * @param {number} blockStartRaid
   * @param {number} currentBlock
   * @return {number} Time remaining in milliseconds (0 once the shield is broken)
   */
  getShieldTimeRemaining(planetaryShield, blockStartRaid, currentBlock) {
    const range = Number(raidRange(planetaryShield ?? 0));
    if (range === 0) return 0;
    const age = Math.max(currentBlock - blockStartRaid, 0);
    return Math.max(this.getTotalBlocksNeeded(range) - age, 0) * TASK.ESTIMATED_BLOCK_TIME;
  }
}
