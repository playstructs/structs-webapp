import {CHAIN} from "../constants/ChainConstants";

// Allow time for signing, simulation and inclusion, while bounding a lost send.
// This is a client validity window, not a chain permission or cooldown setting.
export const TRANSACTION_VALIDITY_BLOCKS = 60n;

/** The installed Comet API uses Number for heights. Refuse lossy conversion. */
export function exactQueryHeight(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || value.length > 16 || !/^[1-9][0-9]*$/.test(value)
      || BigInt(value) > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Unsupported or invalid chain query height');
  }
  return value;
}

/** Whether response metadata comes from the chain and API release this client supports. */
export function isSupportedSnapshot(meta) {
  return meta.chain_id === CHAIN.ID
    && meta.protocol === CHAIN.PROTOCOL
    && meta.api_contract === CHAIN.API_CONTRACT
    && meta.cache_epoch === `${CHAIN.API_CONTRACT}:${CHAIN.PROTOCOL}`
    && meta.activation_height === CHAIN.UPGRADE_HEIGHT
    && meta.inventory_authority === 'current-claims-v1';
}

/** @return {boolean} whether this names a structsd release, though not necessarily this client's */
export function isProtocolName(value) {
  return typeof value === 'string' && /^v[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/.test(value);
}

/** Consent an earlier release collected can still be recognized, but not signed. */
export function assertCurrentProtocol(context) {
  if (context?.protocol !== CHAIN.PROTOCOL) throw new Error('Consent was given under another release');
}

/** A delayed block notification cannot make a newer verified snapshot look older. */
export function maxQueryHeight(height, other = height) {
  const first = exactQueryHeight(height);
  const second = exactQueryHeight(other);
  return BigInt(first) > BigInt(second) ? first : second;
}

/**
 * Validate the metadata belonging to the data actually used by an action.
 * A block response alone cannot certify a separate inventory/work response.
 * This establishes protocol agreement, not live spendability or permissions.
 */
export function validateSigningSnapshot(meta, observed, requiredModels = []) {
  return validateIndexedSnapshot(meta,observed,requiredModels,true);
}

/** Data may be complete while catching up; only signing requires a current writer. */
export function validateReadSnapshot(meta, observed, requiredModels = []) {
  return validateIndexedSnapshot(meta,observed,requiredModels,false);
}

function validateIndexedSnapshot(meta, observed, requiredModels, signing) {
  const observedHeight = exactQueryHeight(observed?.height);
  const indexed = exactQueryHeight(meta?.indexed_height);
  const height = exactQueryHeight(meta?.height);
  const tip = exactQueryHeight(meta?.observed_tip);
  if (observed.chainId !== CHAIN.ID || !isSupportedSnapshot(meta) || meta.observed_protocol !== CHAIN.PROTOCOL
      || meta.data_ready !== true || (signing && meta.transaction_ready !== true) || height !== indexed
      || BigInt(indexed) > BigInt(observedHeight) || BigInt(tip) < BigInt(indexed)) {
    throw new Error('Indexed data and signing protocol are not ready');
  }
  if (!Array.isArray(requiredModels) || !Array.isArray(meta.required_models)) {
    throw new Error('Required signing models are unavailable');
  }
  for (const name of requiredModels) {
    if (typeof name !== 'string' || !name || !meta.required_models.includes(name)
        || meta.models?.[name]?.ready !== true || meta.models[name].height !== height) {
      throw new Error('Required signing model is not ready');
    }
  }
  return Object.freeze({
    chainId: observed.chainId, protocol: CHAIN.PROTOCOL, indexedHeight: indexed, observedHeight,
    timeoutHeight: (BigInt(observedHeight) + TRANSACTION_VALIDITY_BLOCKS).toString(),
  });
}
