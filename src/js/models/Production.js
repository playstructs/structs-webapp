/**
 * Where an extractor or refinery stands with its daily steps (view.production).
 */
export class Production {

  constructor() {
    this.struct_id = null;
    this.player_id = null;
    this.planet_id = null;
    /** @type {string|null} TASK_TYPES.MINE or TASK_TYPES.REFINE */
    this.category = null;
    /** @type {number} Steps in one run. */
    this.required = 0;
    /** @type {number} Steps done in the current run; back to 0 once it pays out or lapses. */
    this.progress = 0;
    this.solved_today = false;
    this.online = false;
    /** @type {string} Why the struct cannot be switched on, or '' when it can. */
    this.activation_blocker = '';
    /** @type {string} Why the chain would refuse a proof right now, or ''. */
    this.submission_blocker = '';
    /** @type {string|null} Unix seconds of the next Daily Reset. */
    this.deadline = null;
    /** @type {boolean} Whether a run was lost to a missed day and has not been restarted. */
    this.progress_reset = false;
  }

  /**
   * @return {boolean} whether today's step was the last of a run
   */
  isRunComplete() {
    return this.solved_today && this.progress === 0;
  }

  /**
   * @return {number} steps to show as done; a finished run stays up until the Daily Reset
   */
  getStepsDone() {
    return this.isRunComplete() ? this.required : this.progress;
  }

  /**
   * @return {number} the step being worked on, or up next, counted from 1
   */
  getCurrentStep() {
    return this.progress + 1;
  }

  /**
   * @return {number} Unix milliseconds of the next Daily Reset
   */
  getResetTime() {
    return Number(this.deadline) * 1000;
  }
}
