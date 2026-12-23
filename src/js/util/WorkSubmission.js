import {TxBody, TxRaw} from "cosmjs-types/cosmos/tx/v1beta1/tx";
import {CHAIN} from "../constants/ChainConstants";
import {TX_STATUS} from "../models/SigningTransaction";
import {exactQueryHeight} from "./ChainProtocol";
import {isUint64} from "./ExactInteger";
import {submissionBytes} from "./SignedSubmission";
import {workProof} from "./WorkDifficulty";

const messages=Object.freeze({BUILD:'MsgStructBuildComplete',MINE:'MsgStructOreMinerComplete',
  REFINE:'MsgStructOreRefineryComplete',RAID:'MsgPlanetRaidComplete'});

/** The message that completes this work. */
export function workMessageIdentity(state) {
  if (!Object.hasOwn(messages, state.task_type) || typeof state.object_id !== 'string' || !state.object_id
      || !/^[0-9a-f]{64}$/.test(state.challenge ?? '')) throw new Error('Invalid proof work identity');
  return {
    typeUrl: `/structs.structs.${messages[state.task_type]}`,
    field: state.task_type === 'RAID' ? 'fleetId' : 'structId',
  };
}

/**
 * The challenge binds object, raid target and opening block, so a proof still identifies its work after a reload.
 *
 * @return {string|null} the nonce this transaction proves the work with, or null when it is for something else
 */
export function workSubmissionNonce(tx, state, registry) {
  const expected=workMessageIdentity(state);
  let message=tx.intent?.kind === 'gameplay' ? {typeUrl:tx.intent.typeUrl,payload:tx.intent.payload} : tx.message;
  if (tx.submission) {
    const body=TxBody.decode(TxRaw.decode(submissionBytes(tx.submission)).bodyBytes);
    if (body.messages.length !== 1 || body.messages[0].typeUrl !== expected.typeUrl) return null;
    const payload=registry.decode(body.messages[0]);
    if (payload.creator !== tx.accountAddress) throw new Error('Proof submission signer changed');
    message={typeUrl:body.messages[0].typeUrl,payload};
  }
  const matches = message?.typeUrl === expected.typeUrl && message.payload?.[expected.field] === state.object_id
    && typeof message.payload.nonce === 'string' && typeof message.payload.proof === 'string'
    && isUint64(message.payload.nonce) && workProof(state.challenge, message.payload.nonce) === message.payload.proof;
  return matches ? message.payload.nonce : null;
}

export function workSubmissionMatches(tx, state, registry) {
  return workSubmissionNonce(tx, state, registry) !== null;
}

export function workSubmissionCommit(tx, state, registry) {
  if (tx.status !== TX_STATUS.SUCCEEDED || tx.response?.stage !== 'committed' || tx.response.code !== 0
      || tx.response.chainId !== CHAIN.ID || tx.response.transactionHash !== tx.submission?.hash
      || !/^[A-F0-9]{64}$/.test(tx.response.blockHash ?? '') || !workSubmissionMatches(tx,state,registry)) {
    throw new Error('Work completion needs matching committed evidence');
  }
  return exactQueryHeight(tx.response.height);
}

/**
 * An attempt can wait long after it is queued, and be refused without being sent.
 *
 * @return {bigint} the last block it is known to have been tried at
 */
export function workAttemptHeight(tx) {
  let height=0n;
  for (const value of [tx.enqueuedAtBlock,tx.submission?.observedHeight,tx.response?.height,tx.refusedAtBlock]) {
    if (value == null || value === 0) continue;
    const candidate=BigInt(exactQueryHeight(value));
    if (candidate > height) height=candidate;
  }
  return height;
}
