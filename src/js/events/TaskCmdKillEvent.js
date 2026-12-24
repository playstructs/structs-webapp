import {EVENTS} from "../constants/Events";

export class TaskCmdKillEvent extends CustomEvent {
  /**
   * @param {string} pid
   * @param {number|null} block the one that ended the work, if the chain did
   */
  constructor(pid, block = null) {
    super(EVENTS.TASK_CMD_KILL);
    this.pid = pid;
    this.block = block;
  }
}
