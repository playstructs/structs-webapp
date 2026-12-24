import {CHAIN} from "../constants/ChainConstants";
import {assertCurrentProtocol, exactQueryHeight, isProtocolName} from "./ChainProtocol";
import {transferAddress} from "./TransferIntent";
import {isObjectId, uint64} from "./ExactInteger";

/** The shape of a consent from any release; signing or approving one also needs assertCurrentProtocol. */
export function registrationProofContext(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || typeof value.source_height !== 'string'
      || !isObjectId(value.player_id,1)) throw new Error('Invalid registration proof context');
  transferAddress(value.address);
  exactQueryHeight(value.source_height);
  if (value.chain_id !== CHAIN.ID || !isProtocolName(value.protocol) || value.registered_player_id !== '') {
    throw new Error('Registration proof is stale or already associated');
  }
  uint64(value.proof_nonce);
  if (value.timeout_height !== '0') throw new Error('Unexpected registration proof expiry');
  return Object.freeze({chain_id:value.chain_id,protocol:value.protocol,source_height:value.source_height,player_id:value.player_id,
    address:value.address,proof_nonce:value.proof_nonce,registered_player_id:'',timeout_height:value.timeout_height});
}

export function registrationProofMessage(value) {
  const context = registrationProofContext(value);
  return `CHAIN${context.chain_id}|REGISTERADDRESSPLAYER${context.player_id}ADDRESS${context.address}NONCE${context.proof_nonce}`;
}

export function pendingRegistrationProof(row) {
  const context = registrationProofContext({chain_id:row.proof_chain_id,protocol:row.proof_protocol,source_height:row.proof_height,
    player_id:row.player_id,address:row.address,proof_nonce:row.proof_nonce,
    registered_player_id:'',timeout_height:row.proof_timeout_height});
  assertCurrentProtocol(context);
  return context;
}
