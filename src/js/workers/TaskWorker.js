import {TASK} from "../constants/TaskConstants";
import {TASK_STATUS} from "../constants/TaskStatus";
import {TaskStateFactory} from "../factories/TaskStateFactory";
import {NonceHasher} from "../util/NonceHasher";
import {proofScore} from "../util/WorkDifficulty";

let state = null;
let hasher = null;
let revision = 0;
let scheduled = false;
const batchChannel = new MessageChannel();
batchChannel.port1.onmessage = work;
let sessionIterations = 0;
let sinceCheckpoint = 0;
const taskStateFactory = new TaskStateFactory();

/** Moves a better score found by the hasher into the task as its candidate. */
function saveCandidate() {
    if (hasher.bestNonce !== null && String(hasher.bestNonce) !== state.result_nonce
        && (!state.result_exists || hasher.bestScore() < proofScore(state.result_hash))) {
        state.setCandidate(hasher.bestNonce);
    }
}

function publish() {
    saveCandidate();
    sinceCheckpoint = 0;
    postMessage({version: TASK.WORKER_VERSION, revision, state});
}

/** The lowest score so far, including one carried over from an earlier worker. */
function bestScore() {
    const found = hasher.bestNonce === null ? null : hasher.bestScore();
    const saved = state.result_exists ? proofScore(state.result_hash) : null;
    if (found === null || saved === null) return found ?? saved;
    return found < saved ? found : saved;
}

onmessage = function(process_request) {
    const request = process_request.data;
    if (request?.version !== TASK.WORKER_VERSION || !Number.isSafeInteger(request.revision)
        || request.revision <= revision) return;
    if (request.kind === 'start' && state === null) {
        state = taskStateFactory.make(request.state);
        hasher = new NonceHasher(state.challenge);
        if (state.status === TASK_STATUS.STARTING) state.setStatus(TASK_STATUS.WAITING);
    } else if (request.kind === 'update' && state?.isSameWork(request.state)) {
        state.updateRules(request.state);
        // A candidate that passed an earlier target remains useful, but must
        // pass the current one before it can complete this task.
        if (state.isCompleted() && !state.checkResultProof()) state.setStatus(TASK_STATUS.WAITING);
    } else {
        return;
    }
    revision = request.revision;
    publish();
    schedule();
};

function schedule() {
    if (!scheduled && !state.isCompleted()) {
        scheduled = true;
        // A posted task yields for rule updates without nested-timer clamping.
        batchChannel.port2.postMessage(null);
    }
}

function work() {
    scheduled = false;
    // Only a received chain height/rule update makes a proof eligible or wakes
    // a waiting worker. Wall time is useful for UI estimates, never for this.
    const limit = state.getScoreLimit();
    const best = bestScore();
    if (limit > 0n && best !== null && best <= limit) {
        saveCandidate();
        state.setCompleted();
        publish();
        return;
    }
    if (state.isWaiting()) {
        if (!state.isWorthHashing()) return;
        state.setStatus(TASK_STATUS.RUNNING);
        publish();
    }
    if (!state.isRunning()) return;

    // Yield after bounded work so height, rule and cancellation messages can
    // be processed even while the current target is too hard to meet.
    hasher.scan(state.nonce_current, TASK.HASH_BATCH_SIZE);
    state.nonce_current += TASK.HASH_BATCH_SIZE;
    state.iterations += TASK.HASH_BATCH_SIZE;
    state.iterations_since_last_start = sessionIterations += TASK.HASH_BATCH_SIZE;
    if ((sinceCheckpoint += TASK.HASH_BATCH_SIZE) >= TASK.CHECKPOINT_COMMIT) publish();
    schedule();
}
