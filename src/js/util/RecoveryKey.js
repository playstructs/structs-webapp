import {EnglishMnemonic} from "@cosmjs/crypto";

/**
 * Puts a typed or pasted recovery key in the form it was issued in: BIP39
 * words are lowercase and single-spaced, so stray case and whitespace (a
 * capitalised first word, a trailing space from a paste, a line break) are
 * not part of the key.
 *
 * @param {string} recoveryKey
 * @return {string}
 */
export function normalizeRecoveryKey(recoveryKey) {
  return String(recoveryKey ?? '').trim().split(/\s+/).join(' ').toLowerCase();
}

/**
 * Whether the key is a valid BIP39 phrase: known words and a matching
 * checksum. A key that isn't can't belong to any account.
 *
 * @param {string} recoveryKey normalised (normalizeRecoveryKey)
 * @return {boolean}
 */
export function isWellFormedRecoveryKey(recoveryKey) {
  try {
    new EnglishMnemonic(recoveryKey);
    return true;
  } catch (error) {
    return false;
  }
}
