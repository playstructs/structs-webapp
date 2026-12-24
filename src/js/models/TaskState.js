import {TASK} from "../constants/TaskConstants";
import {TASK_STATUS} from "../constants/TaskStatus";
import {proofScore, timedTarget, workProof, workUint64} from "../util/WorkDifficulty";
import {estimateBlocksToSolve} from "../util/DifficultyEstimator";


export class TaskState {
  constructor() {
    this.status = TASK_STATUS.INITIATED;
    this.object_id = null;
    this.target_id = null;
    this.object_type = null;
    this.task_type = null;

    /** @type {string|null} The chain's 32-byte challenge, as hex. It identifies the work. */
    this.challenge = null;
    this.nonce_start = Math.floor(Math.random() * 2 ** 52);
    this.nonce_current = this.nonce_start;
    this.iterations = 0;
    this.iterations_since_last_start = 0;
    this.process_start_time = new Date();
    this.process_end_time = null;

    /** @type {string|null} Range of a build or raid, which gets easier with age. */
    this.work_range = null;
    /** @type {string|null} Fixed score limit of a daily extraction or refinement step. */
    this.score_limit = null;
    this.first_legal_height = null;
    /** @type {string|null} Unix seconds at which a daily step expires. */
    this.deadline = null;
    this.step = null;
    /** @type {string|null} Why the chain would refuse a finished proof right now. */
    this.submission_blocker = null;
    this.rules_height = null;
    this.block_start = null;
    this.block_checkpoint = null;
    this.block_checkpoint_time = null;
    this.block_current_estimated = null;
    this.result_exists = false;
    this.result_nonce = null;
    this.result_hash = null;

    this.estimated_hashrate = TASK.HASHRATE_INITIAL_ESTIMATE;
    this.estimated_block_start_offset = 0;
    this.last_status_change_time = new Date();
  }

  /**
   * @return {boolean}
   */
  isCompleted() {
    return this.status === TASK_STATUS.COMPLETED;
  }

  /**
   * @return {boolean}
   */
  isWaiting() {
    return this.status === TASK_STATUS.WAITING;
  }

  /**
   * @return {boolean}
   */
  isRunning() {
    return this.status === TASK_STATUS.RUNNING;
  }

  /**
   * @return {string}
   */
  toLog(){
    return JSON.stringify(this, null, 2);
  }

  /**
   * @param {number} block
   */
  setBlockCheckpoint(block) {
    const next = workUint64(block);
    if (this.block_checkpoint !== null && next < workUint64(this.block_checkpoint)) return;
    this.block_checkpoint_time = new Date();
    this.block_checkpoint = String(next);
    this.block_current_estimated = Number(next);
  }

  /**
   * @param {string} status
   */
  setStatus(status) {
    this.last_status_change_time = new Date();
    this.status = status
  }

  /**
   * Keeps the best candidate so far. It completes the task only once the chain
   * would accept its score.
   *
   * @param {number} nonce
   */
  setCandidate(nonce) {
    this.result_exists = true;
    this.result_nonce = String(nonce);
    this.result_hash = workProof(this.challenge, this.result_nonce);
  }

  setCompleted() {
    this.status = TASK_STATUS.COMPLETED;
    this.process_end_time = new Date();
  }

  getObjectId() {
    return this.object_id;
  }

  /**
   * @return {string}
   */
  getPID() {
    return this.object_id;
  }

  /** The challenge binds the object, target, opening block and activation. */
  isSameWork(other) {
    return this.object_id === other.object_id && this.target_id === other.target_id
      && this.task_type === other.task_type && this.challenge === other.challenge;
  }

  /** Keep searched nonces and proof candidates when only the rule or observed height changes. */
  updateRules(other) {
    if (!this.isSameWork(other)) throw new Error('Cannot update a different work identity');
    this.setBlockCheckpoint(other.block_checkpoint);
    // A delayed response or unversioned notification cannot overwrite a rule
    // already read from a newer indexed snapshot.
    if (this.rules_height !== null && (other.rules_height == null
        || workUint64(other.rules_height) < workUint64(this.rules_height))) return;
    for (const field of ['work_range', 'score_limit', 'first_legal_height', 'deadline', 'submission_blocker', 'rules_height']) {
      this[field] = other[field];
    }
  }

  /**
   * @return {boolean} whether this is one of the fixed daily extraction or refinement steps
   */
  isDaily() {
    return this.score_limit !== null;
  }

  /**
   * @param {number|null} blockTime the latest block's own time, or null before one has arrived
   * @return {boolean} whether the daily window this step belongs to has closed
   */
  isExpired(blockTime) {
    return this.deadline !== null && blockTime !== null && blockTime >= Number(this.deadline) * 1000;
  }

  /**
   * The highest score the chain accepts in a block at the observed height.
   *
   * @return {bigint} 0 while no proof would be accepted
   */
  getScoreLimit() {
    if (this.isDaily()) {
      return workUint64(this.block_checkpoint) >= workUint64(this.first_legal_height)
        ? workUint64(this.score_limit)
        : 0n;
    }
    return timedTarget(this.block_start, this.work_range, this.block_checkpoint).limit;
  }

  /**
   * @return {boolean} whether searching now can still produce a useful score
   */
  isWorthHashing() {
    return this.isDaily()
      || timedTarget(this.block_start, this.work_range, this.block_checkpoint).bits <= TASK.HASH_AHEAD_BITS;
  }

  /**
   * @return {number} expected hashes for one daily step
   */
  getDailyWork() {
    return 2 ** 64 / (Number(this.score_limit) + 1);
  }

  /**
   * How far along the task looks. A daily step has no fixed length, so this is
   * the chance that the hashes done so far would have solved it: it always
   * moves forward and only reaches 1 with a proof.
   *
   * @param {number} hashrate
   * @param {number} blockStartOffset
   * @return {number} Percent complete (0.0 to 1.0)
   */
  getPercentCompleteEstimate(hashrate = this.getHashrate(), blockStartOffset = this.estimated_block_start_offset) {
    if (this.isCompleted()) {
      return 1.0;
    }
    if (this.isDaily()) {
      return 1 - Math.exp(-this.iterations / this.getDailyWork());
    }

    // Age represents blocks processed since start
    const age = this.block_current_estimated - this.block_start;

    // Get the blocks remaining using current hash rate
    const blocksRemaining = this.getBlockRemainingEstimate(hashrate, blockStartOffset);

    // Total blocks needed = blocks already processed + blocks remaining
    const totalBlocks = age + blocksRemaining;

    // Percent complete = blocks processed / total blocks needed
    const percent = totalBlocks > 0 ? age / totalBlocks : 0.0;

    return Math.min(1.0, Math.max(0.0, percent));
  }


  /**
   * @param {number} hashrate
   * @param {number} blockStartOffset
   * @return {number}
   */
  getBlockRemainingEstimate(hashrate= this.getHashrate(), blockStartOffset = this.estimated_block_start_offset) {
    if (this.isCompleted()) {
      return 0;
    }
    if (this.isDaily()) {
      return Math.ceil(this.getTimeRemainingEstimate(hashrate, blockStartOffset) / TASK.ESTIMATED_BLOCK_TIME);
    }

    return blockStartOffset + estimateBlocksToSolve(
      Number(this.work_range),
      this.getCurrentAgeEstimate() + blockStartOffset,
      hashrate * TASK.ESTIMATED_BLOCK_TIME,
      this.iterations
    );
  }


  /**
   * @param {number} hashrate
   * @param {number} blockStartOffset
   * @return {number}
   */
  getTimeRemainingEstimate(hashrate= this.getHashrate(), blockStartOffset = this.estimated_block_start_offset) {
    if (this.isDaily()) {
      if (this.isCompleted()) return 0;
      const total = this.getDailyWork() / Math.max(hashrate, 1);
      return blockStartOffset * TASK.ESTIMATED_BLOCK_TIME + total * (1 - this.getPercentCompleteEstimate());
    }
    const blocksAhead = this.getBlockRemainingEstimate(hashrate, blockStartOffset);
    return blocksAhead * TASK.ESTIMATED_BLOCK_TIME;
  }

  /**
   * @return {number}
   */
  getHashrate() {
    if (!this.isRunning()) {
      return this.estimated_hashrate;
    }

    const current_time = new Date();
    return this.iterations_since_last_start / (Math.floor((current_time - this.last_status_change_time)) * 1);
  }

  /**
   * @return {number}
   */
  getCurrentAgeEstimate() {
    const current_time = new Date();
    const estimated_blocks_past = Math.floor((current_time - this.block_checkpoint_time) / TASK.ESTIMATED_BLOCK_TIME);
    this.block_current_estimated = Math.floor(Number(this.block_checkpoint) + estimated_blocks_past);

    return this.block_current_estimated - this.block_start;
  }

  /**
   * Whether the candidate is a real proof whose score the chain would accept at
   * the observed height.
   *
   * @return {boolean}
   */
  checkResultProof() {
    if (!this.result_exists || this.result_nonce === null) return false;
    const limit = this.getScoreLimit();
    return limit > 0n
      && workProof(this.challenge, this.result_nonce) === this.result_hash
      && proofScore(this.result_hash) <= limit;
  }

  /**
   * A visiting raid fleet or missing ore blocks a daily step without spoiling
   * its proof, so a finished one waits for the blocker to clear.
   *
   * @return {boolean}
   */
  isSubmissionHeld() {
    return ['under_raid', 'no_ore'].includes(this.submission_blocker);
  }
}
