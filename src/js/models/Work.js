export class Work {

  constructor() {
    this.object_id = null;
    this.player_id = null;
    this.target_id = null;
    this.category = null;
    this.challenge = null;
    this.proof_version = null;
    this.block_start = null;
    /** @type {string|null} Range of a build or raid. */
    this.work_range = null;
    /** @type {string|null} Fixed score limit of a daily extraction or refinement step. */
    this.score_limit = null;
    this.first_legal_height = null;
    this.deadline = null;
    this.step = null;
    this.status = null;
    this.submission_blocker = null;
  }

}
