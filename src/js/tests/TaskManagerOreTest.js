import {DTest, DTestSuite} from "../framework/DTestFramework";
import {SimulatedTaskManager} from "../tutorial/SimulatedTaskManager";
import {TaskStateFactory} from "../factories/TaskStateFactory";
import {TASK_TYPES} from "../constants/TaskTypes";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {KeyPlayer} from "../models/KeyPlayer";
import {Player} from "../models/Player";
import {KeyPlayerOreListener} from "../grass_listeners/KeyPlayerOreListener";
import {EVENTS} from "../constants/Events";

/**
 * Covers the decisions TaskManager makes about daily extraction and refinement:
 * each step has its own challenge and closes at the end of the UTC day.
 *
 * spawn and terminate are replaced with recorders so no Web Worker is started;
 * what is under test is which structs get started and stopped, and on what
 * challenge.
 */
export class TaskManagerOreTest extends DTestSuite {

  constructor() {
    super('TaskManagerOreTest');
  }

  /**
   * @return {TaskManager}
   */
  static makeTaskManager() {
    const gameState = {
      currentBlockHeight: 1000,
      currentBlockTime: Date.now(),
      keyPlayers: {
        [PLAYER_TYPES.PLAYER]: {id: '1-1'}
      }
    };

    const taskManager = new SimulatedTaskManager(gameState, {simulated:true}, {}, new TaskStateFactory());

    taskManager.spawned = [];
    taskManager.terminated = [];

    taskManager.spawn = function (task_state) {
      this.spawned.push(task_state);
      return task_state.getPID();
    }.bind(taskManager);

    taskManager.terminate = function (pid) {
      this.terminated.push(pid);
      delete this.processes[pid];
    }.bind(taskManager);

    return taskManager;
  }

  /**
   * Stands in for a live process without starting a worker.
   *
   * @param {TaskManager} taskManager
   * @param {string} pid
   * @param {string} taskType
   * @param {string|null} deadline Unix seconds
   */
  static givenRunningTask(taskManager, pid, taskType, deadline = null) {
    const work = {...TaskManagerOreTest.makeWork(pid, taskType), deadline};
    taskManager.processes[pid] = {state: new TaskStateFactory().initTaskFromWork(work)};
    taskManager.running_queue.push(pid);
  }

  /**
   * @param {string} object_id
   * @param {string} category
   * @param {object} [extra]
   * @return {object}
   */
  static makeWork(object_id, category, extra = {}) {
    return {
      object_id: object_id,
      player_id: '1-1',
      target_id: object_id,
      category: category,
      challenge: 'ab'.repeat(32),
      block_start: '900',
      work_range: null,
      score_limit: '30744573456',
      first_legal_height: '901',
      deadline: String(Math.floor(Date.now() / 1000) + 3600),
      step: 1,
      submission_blocker: '',
      ...extra
    };
  }

  /**
   * Delivers a GRASS ore update for a key player holding the given ore, and
   * collects what the listener dispatched instead of broadcasting it to every
   * task manager the other tests have left listening.
   *
   * @param {string} playerType
   * @param {number|string|null} oreBefore
   * @param {number} oreAfter
   * @return {string[]} the dispatched event types
   */
  static whenOreChanges(playerType, oreBefore, oreAfter) {
    const keyPlayer = new KeyPlayer(playerType, false);
    keyPlayer.id = '1-1';
    keyPlayer.player = new Player();
    keyPlayer.player.ore = oreBefore;

    const listener = new KeyPlayerOreListener({keyPlayers: {[playerType]: keyPlayer}}, {}, playerType);

    const dispatched = [];
    const dispatchEvent = window.dispatchEvent;
    window.dispatchEvent = (event) => {
      dispatched.push(event.type);
      return true;
    };

    try {
      listener.handler({category: 'ore', subject: 'structs.grid.player.1-1.1-1', value: oreAfter});
    } finally {
      window.dispatchEvent = dispatchEvent;
    }

    return dispatched;
  }

  indexedStepsStartTheirOwnTypeTest = new DTest('indexedStepsStartTheirOwnTypeTest', function() {
    const taskManager = TaskManagerOreTest.makeTaskManager();

    taskManager.syncOreTasks(TASK_TYPES.MINE, [
      TaskManagerOreTest.makeWork('5-1', TASK_TYPES.MINE),
      TaskManagerOreTest.makeWork('5-3', TASK_TYPES.REFINE)
    ]);

    this.assertArrayEquals(taskManager.spawned.map((task) => task.object_id), ['5-1']);
    this.assertEquals(taskManager.spawned[0].challenge, 'ab'.repeat(32));
    this.assertEquals(taskManager.spawned[0].score_limit, '30744573456');
  });

  // The process receives current rules even when its challenge is unchanged;
  // TaskProcess updates that worker in place and preserves its nonce progress.
  unchangedStepRefreshesRulesTest = new DTest('unchangedStepRefreshesRulesTest', function() {
    const taskManager = TaskManagerOreTest.makeTaskManager();
    TaskManagerOreTest.givenRunningTask(taskManager, '5-1', TASK_TYPES.MINE);

    taskManager.syncOreTasks(TASK_TYPES.MINE, [TaskManagerOreTest.makeWork('5-1', TASK_TYPES.MINE)]);

    this.assertEquals(taskManager.spawned.length, 1);
    this.assertEquals(taskManager.terminated.length, 0);
  });

  // A solved, switched off or destroyed rig simply falls off the work list.
  structMissingFromWorkIsStoppedTest = new DTest('structMissingFromWorkIsStoppedTest', function() {
    const taskManager = TaskManagerOreTest.makeTaskManager();
    TaskManagerOreTest.givenRunningTask(taskManager, '5-1', TASK_TYPES.MINE);

    taskManager.syncOreTasks(TASK_TYPES.MINE, []);

    this.assertArrayEquals(taskManager.terminated, ['5-1']);
    this.assertEquals(taskManager.spawned.length, 0);
  });

  otherTaskTypesAreLeftAloneTest = new DTest('otherTaskTypesAreLeftAloneTest', function() {
    const taskManager = TaskManagerOreTest.makeTaskManager();
    TaskManagerOreTest.givenRunningTask(taskManager, '5-9', TASK_TYPES.BUILD);
    TaskManagerOreTest.givenRunningTask(taskManager, '5-8', TASK_TYPES.REFINE);

    taskManager.syncOreTasks(TASK_TYPES.MINE, []);

    this.assertEquals(taskManager.terminated.length, 0);
  });

  // The proof stays valid through a raid, so only its submission has to wait.
  blockedStepKeepsHashingTest = new DTest('blockedStepKeepsHashingTest', function(params) {
    const taskManager = TaskManagerOreTest.makeTaskManager();
    TaskManagerOreTest.givenRunningTask(taskManager, '5-1', TASK_TYPES.MINE);

    taskManager.syncOreTasks(TASK_TYPES.MINE, [
      TaskManagerOreTest.makeWork('5-1', TASK_TYPES.MINE, {submission_blocker: params.blocker})
    ]);

    this.assertEquals(taskManager.terminated.length, 0);
    this.assertEquals(taskManager.spawned.length, 1);
    this.assertEquals(taskManager.spawned[0].isSubmissionHeld(), params.held);
  }, function() {
    return [
      {blocker: 'under_raid', held: true},
      {blocker: 'no_ore', held: true},
      {blocker: 'activation_block', held: false},
      {blocker: '', held: false}
    ];
  });

  // The indexer can still list yesterday's step for a moment after midnight.
  expiredStepIsNotStartedTest = new DTest('expiredStepIsNotStartedTest', function() {
    const taskManager = TaskManagerOreTest.makeTaskManager();

    taskManager.syncOreTasks(TASK_TYPES.MINE, [TaskManagerOreTest.makeWork('5-1', TASK_TYPES.MINE, {deadline: '1'})]);

    this.assertEquals(taskManager.spawned.length, 0);
  });

  runningStepStopsAtItsDeadlineTest = new DTest('runningStepStopsAtItsDeadlineTest', function() {
    const taskManager = TaskManagerOreTest.makeTaskManager();
    TaskManagerOreTest.givenRunningTask(taskManager, '5-1', TASK_TYPES.MINE, '1');
    TaskManagerOreTest.givenRunningTask(taskManager, '5-3', TASK_TYPES.REFINE, '99999999999');
    TaskManagerOreTest.givenRunningTask(taskManager, '5-9', TASK_TYPES.BUILD);

    taskManager.dropExpiredWork();

    this.assertArrayEquals(taskManager.terminated, ['5-1']);
    this.assertEquals(taskManager.proofRetryNeeded, true);
  });

  // The day ends when a block says so. A device running 20 minutes fast would
  // otherwise give up its step, or a finished proof, that much early.
  fastDeviceClockKeepsTheStepTest = new DTest('fastDeviceClockKeepsTheStepTest', function(minutesLeft) {
    const taskManager = TaskManagerOreTest.makeTaskManager();
    const deadline = Math.floor(Date.now() / 1000) - 60;
    taskManager.gameState.currentBlockTime = minutesLeft === null ? null : (deadline - minutesLeft * 60) * 1000;
    TaskManagerOreTest.givenRunningTask(taskManager, '5-1', TASK_TYPES.MINE, String(deadline));

    taskManager.dropExpiredWork();
    taskManager.syncOreTasks(TASK_TYPES.MINE, [TaskManagerOreTest.makeWork('5-1', TASK_TYPES.MINE, {deadline: String(deadline)})]);

    const isOver = minutesLeft === 0;
    this.assertEquals(taskManager.terminated.length, isOver ? 1 : 0);
    this.assertEquals(taskManager.spawned.length, isOver ? 0 : 1);
  }, function() {
    // Nothing is known to be over before the first block.
    return [19, 0, null];
  });

  // Refining needs stored ore to start and to submit, so work is looked up
  // again when the last of it goes or the first of it arrives.
  storedOreAppearingOrRunningOutReconcilesTest = new DTest('storedOreAppearingOrRunningOutReconcilesTest', function(params) {
    const dispatched = TaskManagerOreTest.whenOreChanges(params.playerType, params.oreBefore, params.oreAfter);

    this.assertEquals(dispatched.includes(EVENTS.TASK_CMD_RECONCILE), params.reconciles);
  }, function() {
    return [
      {playerType: PLAYER_TYPES.PLAYER, oreBefore: 0, oreAfter: 1, reconciles: true},
      {playerType: PLAYER_TYPES.PLAYER, oreBefore: '0', oreAfter: 1, reconciles: true},
      {playerType: PLAYER_TYPES.PLAYER, oreBefore: 1, oreAfter: 0, reconciles: true},
      {playerType: PLAYER_TYPES.PLAYER, oreBefore: 1, oreAfter: 2, reconciles: false},
      {playerType: PLAYER_TYPES.PLAYER, oreBefore: 0, oreAfter: 0, reconciles: false},
      // Only the player's own refineries are worked on here.
      {playerType: PLAYER_TYPES.RAID_ENEMY, oreBefore: 0, oreAfter: 1, reconciles: false}
    ];
  });
}
