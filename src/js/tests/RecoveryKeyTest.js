import {DTest, DTestSuite} from "../framework/DTestFramework";
import {isWellFormedRecoveryKey, normalizeRecoveryKey} from "../util/RecoveryKey";

export class RecoveryKeyTest extends DTestSuite {

  constructor() {
    super('RecoveryKeyTest');
  }

  normalizeRecoveryKeyTest = new DTest('normalizeRecoveryKeyTest', function(params) {
    this.assertEquals(normalizeRecoveryKey(params.input), params.expected);
  }, function() {
    const key = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
    return [
      {input: key, expected: key},
      {input: `${key} `, expected: key},
      {input: `  ${key}\n`, expected: key},
      {input: key.replace('abandon', 'Abandon'), expected: key},
      {input: key.toUpperCase(), expected: key},
      {input: key.replace(/ /g, '  ').replace('able', 'able\t'), expected: key},
      {input: key.replace('about', '\nabout'), expected: key},
      {input: '', expected: ''},
      {input: '   ', expected: ''},
    ];
  });

  isWellFormedRecoveryKeyTest = new DTest('isWellFormedRecoveryKeyTest', function(params) {
    this.assertEquals(isWellFormedRecoveryKey(params.input), params.expected);
  }, function() {
    const key = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    return [
      {input: key, expected: true},
      {input: key.replace(/about$/, 'abandon'), expected: false}, // checksum
      {input: key.replace(/about$/, 'abuot'), expected: false}, // misspelt
      {input: key.split(' ').slice(1).join(' '), expected: false}, // a word short
      {input: '', expected: false},
    ];
  });
}
