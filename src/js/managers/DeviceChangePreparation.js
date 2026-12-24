import {QueryClientImpl as StructsQuery} from "../ts/structs.structs/types/structs/structs/query";
import {PERMISSIONS} from "../constants/Permissions";
import {STRUCTS_FREE_GAS} from "../constants/Fee";
import {CHAIN} from "../constants/ChainConstants";
import {deviceChangeContext, deviceChangeIntent} from "../util/DeviceChangeIntent";
import {uint64} from "../util/ExactInteger";

/** Capture the address lifetime when the user chooses the operation. */
export async function readDeviceContext(rpc, ownerId, address) {
  const target=await readDeviceAuthority(rpc,address);
  if (target.playerId !== ownerId) throw new Error('Device ownership changed');
  return deviceChangeContext({chain_id:rpc.chainId,protocol:CHAIN.PROTOCOL,source_height:rpc.height,
    proof_nonce:target.proofNonce});
}

export async function readDeviceAuthority(rpc, address) {
  const target=await new StructsQuery(rpc).Address({address});
  if (target.address !== address) throw new Error('Device identity changed');
  uint64(target.permissions);
  return target;
}

/** Raised before revoking an address whose balances would not all move to its player. */
export class PartialSweep extends Error {}

/**
 * The chain moves a revoked address's Alpha and up to 100 other kinds of coin.
 * Anything past that, or locked, stays with a key that may be about to be erased.
 *
 * @return {Promise<boolean>} whether revoking the address now would move everything
 */
export async function sweepsCompletely(rpc, address) {
  const preview=await new StructsQuery(rpc).SweepPreview({address,priorityDenoms:[]});
  return !preview.incomplete;
}

export async function prepareDeviceChange(rpc, tx) {
  const intent=deviceChangeIntent(tx.intent);
  if (BigInt(rpc.height) < BigInt(intent.context.source_height)) {
    throw new Error('Device change is newer than the current chain state');
  }
  const query=new StructsQuery(rpc);
  const actor=await query.Address({address:tx.accountAddress});
  const target=tx.accountAddress === intent.address ? actor : await query.Address({address:intent.address});
  if (actor.address !== tx.accountAddress || actor.playerId !== intent.ownerId
      || target.address !== intent.address || target.playerId !== intent.ownerId
      || target.proofNonce !== intent.context.proof_nonce) {
    throw new Error('Device signing authority or target lifetime changed');
  }
  const player=(await query.Player({id:intent.ownerId})).Player;
  if (player?.id !== intent.ownerId || !player.primaryAddress) throw new Error('Device owner is unavailable');
  const actorMask=uint64(actor.permissions), targetMask=uint64(target.permissions);
  let message;
  if (intent.operation === 'permissions') {
    const desired=uint64(intent.permissions);
    if (target.permissions !== intent.expectedPermissions) throw new Error('Device permissions changed since they were displayed');
    const required=targetMask | desired;
    if ((actorMask & required) !== required) throw new Error('Signing key must hold both existing and replacement permissions');
    if (player.primaryAddress === intent.address && (desired & BigInt(PERMISSIONS.ALL)) !== BigInt(PERMISSIONS.ALL)) {
      throw new Error('Primary device must retain full access');
    }
    message={typeUrl:'/structs.structs.MsgPermissionSetOnAddress',payload:{address:intent.address,permissions:intent.permissions}};
  } else {
    if ((actorMask & BigInt(PERMISSIONS.DELETE)) === 0n) throw new Error('Signing key cannot revoke devices');
    if (player.primaryAddress === intent.address) throw new Error('Primary device cannot be revoked');
    // A compromised target changing its grant must not prevent its revocation.
    message={typeUrl:'/structs.structs.MsgAddressRevoke',payload:{address:intent.address}};
  }
  return {message,fee:{amount:[{denom:'ualpha',amount:'0'}],gas:STRUCTS_FREE_GAS},
    deviceChange:{ownerId:intent.ownerId,address:intent.address,operation:intent.operation,permissions:intent.permissions,
      proofNonce:intent.context.proof_nonce,height:rpc.height}};
}
