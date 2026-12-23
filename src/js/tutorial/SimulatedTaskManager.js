import {TaskManager} from "../managers/TaskManager";

const SIMULATED_PROOF_METHODS = {
  RAID: 'queueMsgPlanetRaidComplete',
  BUILD: 'queueMsgStructBuildComplete',
  MINE: 'queueMsgStructOreMinerComplete',
  REFINE: 'queueMsgStructOreRefineryComplete',
};

/**
 * Task manager for the tutorial. Work comes from the TutorialWorld rather than
 * an indexed snapshot, so there is no snapshot to validate and no saved signing
 * evidence to reconcile.
 */
export class SimulatedTaskManager extends TaskManager {

  /**
   * The tutorial spawns exactly the task it describes.
   *
   * @param {TaskState} task_state
   */
  handleSpawnCommand(task_state) {
    this.spawn(task_state);
  }

  /**
   * @return {boolean}
   */
  hasSavedSubmission() {
    return false;
  }

  /**
   * Hands a finished proof straight to the simulated signing client.
   *
   * @param {TaskState} state
   */
  submitCompletedProof(state) {
    const method = SIMULATED_PROOF_METHODS[state.task_type];
    if (!method) return;
    this.signingClientManager[method](state.object_id, state.result_hash, state.result_nonce)
      .then(() => this.sweep(state.getPID()))
      .catch(error => console.debug('[SimulatedTaskManager] simulated proof unavailable:', error));
  }

  retryCompletedProofs() {
  }

  acceptWorkSnapshot() {
  }

  /**
   * @return {boolean}
   */
  isWorkCurrent() {
    return true;
  }

  requireObservedWork() {
  }
}
