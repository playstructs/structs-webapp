export const TASK = {
  WORKER_VERSION: 'work-v024-1',
  WORKER_HANDSHAKE_TIMEOUT: 10000,
  HASH_BATCH_SIZE: 65536,
  MAX_BLOCKS_WHEN_ESTIMATING: 30000,
  MAX_CONCURRENT_PROCESSES: 5,
  CHECKPOINT_COMMIT: 1048576,
  // Builds and raids open at 31 bits. Hashing starts a little earlier because
  // the best score found before then still counts.
  HASH_AHEAD_BITS: 40,
  // Average over the 40,000 blocks before v0.24.0. Measure it again if the chain's pace changes.
  ESTIMATED_BLOCK_TIME: 1550,
  HASHRATE_INITIAL_ESTIMATE: 1000.0,
  AUTOMATIC_STATUS_INTERVAL: 60000,
  START_DELAY: 8000,
  // Longest wait, about half a minute, before a refused proof is offered again.
  MAX_PROOF_RETRY_BLOCKS: 20,
};
