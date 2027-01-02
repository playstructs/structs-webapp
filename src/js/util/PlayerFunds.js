import {availableAlpha} from "./AvailableAlpha";
import {CHAIN} from "../constants/ChainConstants";
import {maxQueryHeight, validateReadSnapshot} from "./ChainProtocol";
import {transferAddress} from "./TransferIntent";
import {isObjectId} from "./ExactInteger";

/**
 * A display snapshot is exact, but never substitutes for native spend preflight.
 * It stays readable while the indexer catches up; each spend separately requires
 * a snapshot that is ready for signing.
 */
export function playerFunds(player, observedHeight = null) {
  const meta = player?.snapshot_meta;
  const observed = maxQueryHeight(meta?.observed_tip, observedHeight || meta?.observed_tip);
  validateReadSnapshot(meta,{chainId:CHAIN.ID,height:observed},['inventory']);
  if (!isObjectId(player?.id,1)) throw new Error('Invalid funds owner');
  if (player.funds_meta?.ready !== true || player.funds_meta.height !== meta.height
      || typeof player.funds_meta.provisioned !== 'boolean') throw new Error('Vault funds unavailable');
  transferAddress(player.vault_address);
  const alpha = (availableAlpha(player)/1000000n).toString();
  return Object.freeze({ownerId:player.id,height:meta.height,
    alpha,vault_address:player.vault_address,spendable_alpha_p:player.spendable_alpha_p ?? null,
    available_alpha_p:player.available_alpha_p,
    retained_alpha_p:player.retained_alpha_p,
    retained_sources:player.retained_sources ? structuredClone(player.retained_sources) : undefined,
    retained_funds_meta:player.retained_funds_meta ? structuredClone(player.retained_funds_meta) : undefined,
    funds_meta:structuredClone(player.funds_meta),
    snapshot_meta:structuredClone(meta)});
}
