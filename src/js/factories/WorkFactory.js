import {AbstractFactory} from "../framework/AbstractFactory";
import {Work} from "../models/Work";
import {ORE_TASK_TYPES, TASK_TYPES} from "../constants/TaskTypes";
import {workUint64} from "../util/WorkDifficulty";

/** The only proof format structsd v0.24.0 accepts. */
const WORK_PROOF_VERSION = 1;

export class WorkFactory extends AbstractFactory {

  /**
   * @param {object} obj
   * @return {Work}
   */
  make(obj) {
    if (!obj || !Object.values(TASK_TYPES).includes(obj.category)
        || typeof obj.object_id !== 'string' || !obj.object_id
        || typeof obj.player_id !== 'string' || !obj.player_id
        || (obj.category === TASK_TYPES.RAID && (typeof obj.target_id !== 'string' || !obj.target_id))) {
      throw new Error('Invalid work identity');
    }
    if (obj.proof_version !== WORK_PROOF_VERSION || !/^[0-9a-f]{64}$/.test(obj.challenge)) {
      throw new Error('Unsupported work proof');
    }
    const work = new Work();
    Object.assign(work, obj);
    work.block_start = String(workUint64(obj.block_start));
    work.first_legal_height = String(workUint64(obj.first_legal_height));
    if (ORE_TASK_TYPES.includes(obj.category)) {
      work.score_limit = String(workUint64(obj.score_limit));
      work.deadline = String(workUint64(obj.deadline));
      work.work_range = null;
    } else {
      // The limit of a build or raid follows its age, so the client derives it.
      work.work_range = String(workUint64(obj.work_range));
      work.score_limit = null;
      work.deadline = null;
    }
    return work;
  }

}
