import {QueryClientImpl as StructsQuery} from "../ts/structs.structs/types/structs/structs/query";
import {PERMISSIONS} from "../constants/Permissions";
import {transferAddress, transferIntent} from "../util/TransferIntent";
import {readVaultFunding, collectVaultFunding} from "./VaultFunding";
import {FEE, STRUCTS_FREE_GAS} from "../constants/Fee";
import {isUint64} from "../util/ExactInteger";

/**
 * Build the signed messages for an Alpha transfer. Reads only within the
 * caller's pinned snapshot.
 *
 * @param rpc
 * @param {object} tx
 * @param {object} indexedPlayer
 * @return {Promise<object>}
 */
export async function prepareTransfer(rpc, tx, indexedPlayer) {
  const intent = transferIntent(tx.intent);
  const query = new StructsQuery(rpc);
  const actor = await query.Address({address: tx.accountAddress});
  if (
    actor.address !== tx.accountAddress
    || actor.playerId !== intent.ownerId
    || !isUint64(actor.permissions)
    || (BigInt(actor.permissions) & BigInt(PERMISSIONS.TOKEN_TRANSFER)) === 0n
  ) {
    throw new Error('Signing address cannot transfer these player funds');
  }

  const player = (await query.Player({id: intent.ownerId})).Player;
  if (player?.id !== intent.ownerId || indexedPlayer?.id !== intent.ownerId) {
    throw new Error('Transfer owner changed');
  }

  const vault = await query.Vault({ownerId: intent.ownerId});
  if (vault.ownerId !== intent.ownerId || typeof vault.provisioned !== 'boolean') {
    throw new Error('Invalid source vault');
  }
  const source = transferAddress(vault.address);
  if (
    indexedPlayer.vault_address !== source
    || indexedPlayer.funds_meta?.ready !== true
    || indexedPlayer.funds_meta.height !== indexedPlayer.snapshot_meta?.height
  ) {
    throw new Error('Indexed vault funds are unavailable');
  }
  let destination;
  let message;
  if (intent.recipientId !== null) {
    const recipient = intent.recipientId === intent.ownerId
      ? vault
      : await query.Vault({ownerId: intent.recipientId});
    if (recipient.ownerId !== intent.recipientId || typeof recipient.provisioned !== 'boolean') {
      throw new Error('Invalid recipient vault');
    }
    destination = transferAddress(recipient.address);
    message = {
      typeUrl: '/structs.structs.MsgVaultSend',
      payload: {
        ownerId: intent.ownerId,
        recipientOwnerId: intent.recipientId,
        amount: [{denom: 'ualpha', amount: intent.amount}],
      },
    };
  } else {
    destination = intent.recipientAddress;
  }

  const funds = await readVaultFunding(rpc, intent.ownerId, source, actor, indexedPlayer, BigInt(intent.amount));
  const collection = collectVaultFunding(funds, source, BigInt(intent.amount));

  const spend = message ?? {
    typeUrl: '/structs.structs.MsgPlayerSend',
    payload: {
      fromAddress: source,
      toAddress: destination,
      amount: [{denom: 'ualpha', amount: intent.amount}],
      // Funds can reach a vault before the chain knows whose it is. Naming the
      // owner lets this first withdrawal provision it.
      ...(vault.provisioned ? {} : {fromOwnerId: intent.ownerId}),
    },
  };
  const collects = collection.messages.length > 0;
  return {
    ...(collects
      ? {messages: [...collection.messages, spend], fee: {...FEE, gas: STRUCTS_FREE_GAS}}
      : {message: spend}),
    transfer: {
      ownerId: intent.ownerId,
      source,
      destination,
      denom: 'ualpha',
      amount: intent.amount,
      height: rpc.height,
      funding: collection.funding,
    },
  };
}
