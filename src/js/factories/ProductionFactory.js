import {Production} from "../models/Production";
import {ORE_TASK_TYPES} from "../constants/TaskTypes";
import {workUint64} from "../util/WorkDifficulty";

export class ProductionFactory {

  /**
   * @param {object} obj
   * @return {Production}
   */
  make(obj) {
    if (
      !ORE_TASK_TYPES.includes(obj.category)
      || !Number.isSafeInteger(obj.required)
      || !Number.isSafeInteger(obj.progress)
      || obj.progress < 0
      || obj.progress >= obj.required
    ) {
      throw new Error('Unsupported production record');
    }
    const production = Object.assign(new Production(), obj);
    production.deadline = String(workUint64(obj.deadline));
    return production;
  }

  /**
   * @param {object[]} list
   * @return {Production[]}
   */
  parseList(list) {
    return list.map(obj => this.make(obj));
  }
}
