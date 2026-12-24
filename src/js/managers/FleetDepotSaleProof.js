import {QueryClientImpl as StructsQuery} from "../ts/structs.structs/types/structs/structs/query";
import {TASK} from "../constants/TaskConstants";
import {TASK_STATUS} from "../constants/TaskStatus";
import {createTaskWorker} from "../models/TaskProcess";
import {TaskState} from "../models/TaskState";
import {verifyDepotSaleWork} from "../util/FleetDepotWork";
import {proofScore, workProof} from "../util/WorkDifficulty";

/**
 * Hashes the proof one Fleet Depot sale needs. It stays valid for 3,600 blocks
 * at any depot and price, so a refused sale can be retried without hashing again.
 *
 * @param {ChainQueryClient} chainQuery
 * @param {string} playerId the seller
 * @param {string} structId
 * @param {AbortSignal} signal stops the hashing
 * @return {Promise<{referenceHeight: string, expiresAt: string, proof: string, nonce: string}>}
 */
export async function proveDepotSale(chainQuery, playerId, structId, signal) {
  signal.throwIfAborted();
  const {chainId, data: work} = await chainQuery.readSnapshot(
    rpc => new StructsQuery(rpc).FleetDepotSellWork({structId, referenceHeight: '0'})
  );
  signal.throwIfAborted();
  verifyDepotSaleWork(chainId, playerId, structId, work);
  const {proof, nonce} = await solve(work, signal);
  return {referenceHeight: work.referenceHeight, expiresAt: work.expiresAt, proof, nonce};
}

/**
 * Runs the shared hashing worker on a fixed target. The sale is not a task of
 * the TaskManager: it has no indexed work row and nothing restarts it.
 *
 * @param {QueryFleetDepotSellWorkResponse} work
 * @param {AbortSignal} signal
 * @return {Promise<{proof: string, nonce: string}>}
 */
function solve(work, signal) {
  const state = Object.assign(new TaskState(), {
    status: TASK_STATUS.STARTING,
    object_id: work.structId,
    target_id: work.structId,
    challenge: work.challenge,
    score_limit: work.limit,
    block_start: work.referenceHeight,
    first_legal_height: work.referenceHeight,
  });
  state.setBlockCheckpoint(work.referenceHeight);

  return new Promise((resolve, reject) => {
    const worker = createTaskWorker();
    const finish = (settle, value) => {
      clearTimeout(handshake);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      settle(value);
    };
    const fail = () => finish(reject, new Error('Hashing worker unavailable or incompatible'));
    const abort = () => finish(reject, signal.reason);
    const handshake = setTimeout(fail, TASK.WORKER_HANDSHAKE_TIMEOUT);
    signal.addEventListener('abort', abort);
    worker.onerror = fail;
    worker.onmessage = ({data: reply}) => {
      if (reply?.version !== TASK.WORKER_VERSION) {
        fail();
        return;
      }
      clearTimeout(handshake);
      if (reply.state.status !== TASK_STATUS.COMPLETED) return;
      const {result_hash: proof, result_nonce: nonce} = reply.state;
      if (workProof(work.challenge, nonce) !== proof || proofScore(proof) > BigInt(work.limit)) {
        fail();
        return;
      }
      finish(resolve, {proof, nonce});
    };
    worker.postMessage({version: TASK.WORKER_VERSION, revision: 1, kind: 'start', state});
  });
}
