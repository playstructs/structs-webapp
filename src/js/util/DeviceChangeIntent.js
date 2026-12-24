import {PERMISSIONS} from "../constants/Permissions";
import {CHAIN} from "../constants/ChainConstants";
import {exactQueryHeight, isProtocolName} from "./ChainProtocol";
import {transferAddress} from "./TransferIntent";
import {isObjectId, uint64} from "./ExactInteger";

export const DEVICE_PERMISSION_MASK = BigInt(
  PERMISSIONS.ADMIN | PERMISSIONS.UPDATE | PERMISSIONS.DELETE | PERMISSIONS.ASSETS_ALL
);

/**
 * Change only the two groups exposed by the existing device controls.
 *
 * @param {string} current
 * @param {boolean} manageDevices
 * @param {boolean} transferAssets
 * @return {string}
 */
export function selectedDevicePermissions(current, manageDevices, transferAssets) {
  if (typeof manageDevices !== 'boolean' || typeof transferAssets !== 'boolean') {
    throw new Error('Invalid device permission selection');
  }
  const manage = BigInt(PERMISSIONS.ADMIN | PERMISSIONS.UPDATE | PERMISSIONS.DELETE);
  return (
    (uint64(current) & ~DEVICE_PERMISSION_MASK)
    | (manageDevices ? manage : 0n)
    | (transferAssets ? BigInt(PERMISSIONS.ASSETS_ALL) : 0n)
  ).toString();
}

/**
 * Which device permission groups an approving device may hand out: the chain
 * only registers a new address whose permissions the approver already holds.
 *
 * @param {string|number|null} approverPermissions
 * @return {{manageDevices: boolean, transferAssets: boolean}}
 */
export function grantableDevicePermissions(approverPermissions) {
  const held = approverPermissions === null || approverPermissions === undefined ? 0n : uint64(String(approverPermissions));
  const hasAll = (mask) => (held & BigInt(mask)) === BigInt(mask);
  return {
    manageDevices: hasAll(PERMISSIONS.ADMIN | PERMISSIONS.UPDATE | PERMISSIONS.DELETE),
    transferAssets: hasAll(PERMISSIONS.ASSETS_ALL),
  };
}

/**
 * @param {object} value
 * @return {Readonly<object>}
 */
export function deviceChangeContext(value) {
  if (
    !value
    || typeof value !== 'object'
    || Array.isArray(value)
    || Object.keys(value).sort().join(',') !== 'chain_id,proof_nonce,protocol,source_height'
  ) {
    throw new Error('Invalid device context');
  }
  exactQueryHeight(value.source_height);
  if (
    typeof value.source_height !== 'string'
    || value.chain_id !== CHAIN.ID
    || !isProtocolName(value.protocol)
  ) {
    throw new Error('Invalid device context protocol');
  }
  uint64(value.proof_nonce);
  return Object.freeze({...value});
}

/**
 * Consent selects one address lifetime; an unsigned retry cannot change its owner or mask.
 *
 * @param {object} value
 * @return {Readonly<object>}
 */
export function deviceChangeIntent(value) {
  const fields = ['kind', 'version', 'ownerId', 'address', 'operation', 'permissions', 'expectedPermissions', 'context'];
  if (
    !value
    || typeof value !== 'object'
    || Array.isArray(value)
    || Object.keys(value).length !== fields.length
    || Object.keys(value).some(key => !fields.includes(key))
    || value.kind !== 'device_change'
    || value.version !== 1
    || !['permissions', 'revoke'].includes(value.operation)
    || !isObjectId(value.ownerId, 1)
  ) {
    throw new Error('Invalid device change');
  }
  transferAddress(value.address);
  if (value.operation === 'permissions') {
    uint64(value.permissions);
    uint64(value.expectedPermissions);
  } else if (value.permissions !== null || value.expectedPermissions !== null) {
    throw new Error('Revocation does not select a permission mask');
  }
  return Object.freeze({...value, context: deviceChangeContext(value.context)});
}
