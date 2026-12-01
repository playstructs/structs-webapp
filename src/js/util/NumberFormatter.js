export class NumberFormatter {

  constructor() {
    this.scale = {
      '1': 'k',
      '2': 'M',
      '3': 'G',
      '4': 'T',
      '5': 'P',
      '6': 'E',
      '7': 'Z',
      '8': 'Y',
      '9': 'R',
      '10': 'Q'
    }
  }

  /**
   * @param {number|string} number
   * @return {string}
   */
  format(number) {
    const intString = `${parseInt(`${number}`)}`;
    const numDigits = intString.length;

    if (numDigits <= 3) {
      return intString;
    }

    let remainderDigits = numDigits % 3;
    remainderDigits = remainderDigits === 0 ? 3 : remainderDigits;
    const scaleIndex = ((numDigits - remainderDigits) / 3);
    const unit = this.scale[scaleIndex];

    return intString.substring(0, remainderDigits) + unit;
  }

  /**
   * Every digit, grouped by thousands (1,075), for places with room to be exact.
   *
   * @param {number} number
   * @return {string}
   */
  formatGrouped(number) {
    return Math.trunc(Number(number) || 0).toLocaleString('en-US');
  }

  /** Format exact whole units with the same truncating display suffixes. */
  formatExact(value) {
    const digits = String(value);
    if (!/^(0|[1-9][0-9]*)$/.test(digits)) throw new Error('Invalid exact display amount');
    if (digits.length <= 3) return digits;
    const leading = (digits.length - 1) % 3 + 1;
    const unit = this.scale[(digits.length - leading) / 3];
    return unit ? digits.slice(0, leading) + unit : digits;
  }

  /**
   * Unit labels by power of 1000, cased as the Figma status bar writes them
   * ("+7.63kw"). Plan TODO-6 decides the casing; change it here only.
   */
  static POWER_UNITS = ['w', 'kw', 'Mw', 'Gw', 'Tw', 'Pw'];

  /**
   * Formats watts for the status bar: whole watts below 1000, otherwise two
   * decimals in the largest unit that fits, truncated (never shows more power
   * than there is).
   *
   * @param {number|string} watts
   * @param {boolean} [signed] prefix + for zero and above
   * @return {{value: string, unit: string}} e.g. {value: '+7.63', unit: 'kw'}
   */
  formatPower(watts, signed = true) {
    const units = NumberFormatter.POWER_UNITS;
    const amount = Math.trunc(Number(watts) || 0);
    const sign = amount < 0 ? '-' : (signed ? '+' : '');
    const magnitude = Math.abs(amount);

    let index = 0;
    while (index < units.length - 1 && magnitude >= 1000 ** (index + 1)) {
      index++;
    }

    if (index === 0) {
      return {value: `${sign}${magnitude}`, unit: units[0]};
    }

    // Whole hundredths of the unit, in integers so 7630 W is exactly 7.63 kW.
    const hundredths = Math.trunc(magnitude / (10 ** (3 * index - 2)));
    const whole = Math.trunc(hundredths / 100);
    const fraction = String(hundredths % 100).padStart(2, '0');

    return {value: `${sign}${whole}.${fraction}`, unit: units[index]};
  }

  /**
   * @param {number} ms milliseconds
   * @return {string}
   */
  formatMilliseconds(ms) {
    const timeParts = [];

    const hours = Math.floor(ms / (1000 * 60 * 60));
    const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) {
      timeParts.push(`${hours}h`);
    }

    if (minutes > 0) {
      timeParts.push(`${minutes}m`);
    }

    return timeParts.join(' ');
  }
}
