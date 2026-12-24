/** One gram of Alpha in ualpha, the unit exact balances are kept in. */
const GRAM = 1000000n;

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
   * @param {number|string|bigint} watts
   * @param {boolean} [signed] prefix + for zero and above
   * @return {{value: string, unit: string}} e.g. {value: '+7.63', unit: 'kw'}
   */
  formatPower(watts, signed = true) {
    return NumberFormatter.scaled(watts, NumberFormatter.POWER_UNITS, signed);
  }

  /**
   * Exact watts, grouped by thousands, with the watt unit in small type like the
   * status bar's: "6,197w". For places that spell out the figure the status bar
   * rounds (the Energy Supply tip). Safe as HTML: formatter output only.
   *
   * @param {number|string|bigint} watts
   * @return {string}
   */
  formatPowerExactHTML(watts) {
    const exact = NumberFormatter.wholeBigInt(watts);
    const sign = exact < 0n ? '-' : '';
    const magnitude = (exact < 0n ? -exact : exact).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${sign}${magnitude}<small class="sui-unit">${NumberFormatter.POWER_UNITS[0]}</small>`;
  }

  /**
   * Watts as an amount rather than a change: unsigned, in the largest unit that
   * fits, truncated to two decimals with trailing zeros dropped, and the unit in
   * small type: "575w", "7kw", "7.25kw". For the menu header's load/capacity, a
   * struct's power cost and the energy figures on the menu pages. Safe as HTML: formatter output only.
   *
   * @param {number|string|bigint} watts
   * @return {string}
   */
  formatPowerHTML(watts) {
    const {value, unit} = NumberFormatter.scaled(watts, NumberFormatter.POWER_UNITS, false);
    const trimmed = value.includes('.') ? value.replace(/\.?0+$/, '') : value;
    return `${trimmed}<small class="sui-unit">${unit}</small>`;
  }

  /** Unit labels by power of 1000 for Alpha Ore and Alpha Matter, counted in grams. */
  static MASS_UNITS = ['g', 'kg', 'Mg', 'Gg', 'Tg', 'Pg'];

  /**
   * Formats grams the same way as power: "1g", "999g", "1.25kg", truncated.
   *
   * @param {number|string|bigint} grams
   * @param {boolean} [signed] prefix + for zero and above
   * @return {{value: string, unit: string}} e.g. {value: '1.25', unit: 'kg'}
   */
  formatMass(grams, signed = false) {
    return NumberFormatter.scaled(grams, NumberFormatter.MASS_UNITS, signed);
  }

  /**
   * @param {number|string|bigint} grams
   * @return {string} e.g. "1g", "1.25kg"
   */
  formatGrams(grams) {
    const {value, unit} = this.formatMass(grams);
    return `${value}${unit}`;
  }

  /**
   * @param {number|string|bigint} grams
   * @return {string} the value with its unit in small type, as the net power
   *   readout shows "kw"; only formatter output, so safe as HTML
   */
  formatGramsHTML(grams) {
    const {value, unit} = this.formatMass(grams);
    return `${value}<small class="sui-unit">${unit}</small>`;
  }

  /**
   * An exact balance, for amounts whose fraction of a gram matters: "1.5g".
   * From 1kg up it reads like every other mass, "1.23kg".
   *
   * @param {bigint} ualpha
   * @return {string} safe as HTML: formatter output only
   */
  formatAlphaHTML(ualpha) {
    return ualpha < 1000n * GRAM ? this.formatAlphaExactHTML(ualpha) : this.formatGramsHTML(ualpha / GRAM);
  }

  /**
   * Every digit in grams, grouped by thousands: "1,234.5g". For amounts the
   * player adjusts gram by gram, where "1.23kg" would hide each step.
   *
   * @param {bigint} ualpha
   * @return {string} safe as HTML: formatter output only
   */
  formatAlphaExactHTML(ualpha) {
    const whole = (ualpha / GRAM).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const fraction = (ualpha % GRAM).toString().padStart(6, '0').replace(/0+$/, '');
    return `${whole}${fraction ? `.${fraction}` : ''}<small class="sui-unit">${NumberFormatter.MASS_UNITS[0]}</small>`;
  }

  /**
   * Whole units below 1000, otherwise two decimals in the largest unit that
   * fits, truncated. Exact for balances beyond Number's integer range.
   *
   * @param {number|string|bigint} amount
   * @param {string[]} units labels by power of 1000
   * @param {boolean} signed
   * @return {{value: string, unit: string}}
   */
  static scaled(amount, units, signed) {
    const exact = NumberFormatter.wholeBigInt(amount);
    const sign = exact < 0n ? '-' : (signed ? '+' : '');
    const magnitude = exact < 0n ? -exact : exact;

    let index = 0;
    while (index < units.length - 1 && magnitude >= 1000n ** BigInt(index + 1)) {
      index++;
    }

    if (index === 0) {
      return {value: `${sign}${magnitude}`, unit: units[0]};
    }

    // Whole hundredths of the unit, so 7630 is exactly 7.63 k.
    const hundredths = magnitude / (10n ** BigInt(3 * index - 2));
    const whole = hundredths / 100n;
    const fraction = String(hundredths % 100n).padStart(2, '0');

    return {value: `${sign}${whole}.${fraction}`, unit: units[index]};
  }

  /**
   * @param {*} amount
   * @return {bigint} the amount truncated to a whole number; 0 when unreadable
   */
  static wholeBigInt(amount) {
    if (typeof amount === 'bigint') {
      return amount;
    }
    const text = String(amount ?? '').trim();
    if (/^-?[0-9]+$/.test(text)) {
      return BigInt(text);
    }
    const number = Math.trunc(Number(amount));
    return Number.isFinite(number) ? BigInt(number) : 0n;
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
