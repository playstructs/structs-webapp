import {fromHex, toBech32, toUtf8} from "@cosmjs/encoding";
import {sha256, ripemd160, Secp256k1, Secp256k1Signature} from "@cosmjs/crypto";
import {QueryClientImpl as StructsQuery} from "../ts/structs.structs/types/structs/structs/query";
import {STRUCTS_FREE_GAS} from "../constants/Fee";
import {registrationIntent} from "../util/RegistrationIntent";
import {registrationProofMessage} from "../util/RegistrationProof";
import {uint64} from "../util/ExactInteger";

export async function prepareRegistration(rpc, tx) {
  const intent = registrationIntent(tx.intent);
  if (BigInt(rpc.height) < BigInt(intent.proof.source_height)) {
    throw new Error('Registration proof is newer than the current chain state');
  }
  const query = new StructsQuery(rpc);
  const actor = await query.Address({address:tx.accountAddress});
  const permissions = uint64(intent.permissions);
  if (actor.address !== tx.accountAddress || actor.playerId !== intent.ownerId
      || (uint64(actor.permissions) & permissions) !== permissions) {
    throw new Error('Signing address cannot grant the requested device permissions');
  }
  if ((await query.Player({id:intent.ownerId})).Player?.id !== intent.ownerId) throw new Error('Registration player is unavailable');
  const target = await query.Address({address:intent.address});
  if (target.address !== intent.address || target.playerId !== ''
      || target.proofNonce !== intent.proof.proof_nonce) {
    throw new Error('Registration proof nonce or ownership changed');
  }
  const publicKey = fromHex(intent.pubkey);
  if (toBech32('structs',ripemd160(sha256(publicKey))) !== intent.address
      || !await Secp256k1.verifySignature(Secp256k1Signature.fromFixedLength(fromHex(intent.signature).slice(0,64)),
        sha256(toUtf8(registrationProofMessage(intent.proof))),publicKey)) throw new Error('Invalid device consent signature');
  return {message:{typeUrl:'/structs.structs.MsgAddressRegister',payload:{playerId:intent.ownerId,address:intent.address,
    proofPubKey:intent.pubkey,proofSignature:intent.signature,permissions:intent.permissions}},
    fee:{amount:[{denom:'ualpha',amount:'0'}],gas:STRUCTS_FREE_GAS},
    registration:{playerId:intent.ownerId,address:intent.address,permissions:intent.permissions,proof:intent.proof,height:rpc.height}};
}
