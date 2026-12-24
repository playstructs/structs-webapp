import {TaskState} from "../models/TaskState";
import {AbstractFactory} from "../framework/AbstractFactory";
import {sha256} from "js-sha256";
import {TASK_TYPES} from "../constants/TaskTypes";
import {OBJECT_TYPES as OBJECT_TYPE} from "../constants/ObjectTypes";
import {firstLegalHeight, raidRange, workUint64} from "../util/WorkDifficulty";

export class TaskStateFactory extends AbstractFactory {

  /**
   * @param {object} obj
   * @return {TaskState}
   */
  make(obj) {
    const task_state = new TaskState();
    Object.assign(task_state, obj);

    return task_state;
  }


  /**
   * Describes a raid the client was told about. Real work always uses the
   * indexed record; only the tutorial hashes this, so it has a local challenge.
   *
   * @param {string} fleet_id
   * @param {string} planet_id
   * @param {number} block_start
   * @param {number} planetary_shield
   * @return {TaskState}
   */
  initRaidTask(fleet_id, planet_id, block_start, planetary_shield){
    return this.initLocalTask(TASK_TYPES.RAID, fleet_id, planet_id, block_start, raidRange(planetary_shield));
  }

  /**
   * As initRaidTask, for a struct under construction.
   *
   * @param {string} struct_id
   * @param {string} task_type
   * @param {number} block_start
   * @param {number} work_range
   * @return {TaskState}
   */
  initStructTask(struct_id, task_type, block_start, work_range){
    return this.initLocalTask(task_type, struct_id, struct_id, block_start, workUint64(work_range));
  }

  /**
   * @param {string} task_type
   * @param {string} object_id
   * @param {string} target_id
   * @param {number|string} block_start
   * @param {bigint} work_range
   * @return {TaskState}
   */
  initLocalTask(task_type, object_id, target_id, block_start, work_range) {
    const task_state = new TaskState();
    task_state.task_type = task_type;
    task_state.object_type = task_type === TASK_TYPES.RAID ? OBJECT_TYPE.FLEET : OBJECT_TYPE.STRUCT;
    task_state.object_id = object_id;
    task_state.target_id = target_id;
    task_state.block_start = String(workUint64(block_start));
    task_state.work_range = String(work_range);
    task_state.first_legal_height = String(firstLegalHeight(task_state.block_start, task_state.work_range));
    task_state.challenge = sha256(`${task_type}/${object_id}/${target_id}/${task_state.block_start}`);
    return task_state;
  }

  /**
   * @param {Work} work
   * @return {TaskState}
   */
  initTaskFromWork(work) {
    if (!Object.values(TASK_TYPES).includes(work.category)) {
      throw new Error(`Unknown task type: ${work.category}`);
    }
    const task_state = new TaskState();
    task_state.task_type = work.category;
    task_state.object_type = work.category === TASK_TYPES.RAID ? OBJECT_TYPE.FLEET : OBJECT_TYPE.STRUCT;
    for (const field of ['object_id', 'target_id', 'challenge', 'block_start', 'work_range', 'score_limit',
      'first_legal_height', 'deadline', 'step', 'submission_blocker']) {
      task_state[field] = work[field] ?? null;
    }
    if (work.snapshot_meta?.height != null) {
      task_state.rules_height = String(workUint64(work.snapshot_meta.height));
    }
    return task_state;
  }


}
