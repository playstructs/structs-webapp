import {DTest, DTestSuite} from "../framework/DTestFramework";
import {NumberFormatter} from "../util/NumberFormatter";

export class NumberFormatterTest extends DTestSuite {

  constructor() {
    super('NumberFormatterTest');
  }

  formatTest = new DTest('formatTest', function(params) {
    const numberFormatter = new NumberFormatter();
    this.assertEquals(numberFormatter.format(params.number), params.expected);
  }, function() {
    return [
      {
        number: '100',
        expected: '100'
      },
      {
        number: '100.10',
        expected: '100'
      },
      {
        number: '123456',
        expected: '123k'
      },
      {
        number: `12345678`,
        expected: `12M`
      },
      {
        number: `1234567801`,
        expected: `1G`
      },
    ];
  });

  formatPowerHTMLTest = new DTest('formatPowerHTMLTest', function(params) {
    const numberFormatter = new NumberFormatter();
    this.assertEquals(numberFormatter.formatPowerHTML(params.watts), params.expected);
  }, function() {
    const unit = u => `<small class="sui-unit">${u}</small>`;
    return [
      {watts: 0, expected: `0${unit('w')}`},
      {watts: 575, expected: `575${unit('w')}`},
      {watts: 7000, expected: `7${unit('kw')}`},
      {watts: 7250, expected: `7.25${unit('kw')}`},
      {watts: 7509, expected: `7.5${unit('kw')}`},
      {watts: 100000, expected: `100${unit('kw')}`},
      {watts: '1234567', expected: `1.23${unit('Mw')}`},
    ];
  });

  formatAlphaHTMLTest = new DTest('formatAlphaHTMLTest', function(params) {
    const numberFormatter = new NumberFormatter();
    this.assertEquals(numberFormatter.formatAlphaHTML(params.ualpha), params.expected);
    this.assertEquals(numberFormatter.formatAlphaExactHTML(params.ualpha), params.exact ?? params.expected);
  }, function() {
    const unit = u => `<small class="sui-unit">${u}</small>`;
    return [
      {ualpha: 0n, expected: `0${unit('g')}`},
      {ualpha: 1n, expected: `0.000001${unit('g')}`},
      {ualpha: 1500000n, expected: `1.5${unit('g')}`},
      {ualpha: 3500001n, expected: `3.500001${unit('g')}`},
      {ualpha: 999999999n, expected: `999.999999${unit('g')}`},
      {ualpha: 1000000000n, expected: `1.00${unit('kg')}`, exact: `1,000${unit('g')}`},
      {ualpha: 1234500000n, expected: `1.23${unit('kg')}`, exact: `1,234.5${unit('g')}`},
      {ualpha: 9007199254740993000001n, expected: `9.00${unit('Pg')}`, exact: `9,007,199,254,740,993.000001${unit('g')}`},
    ];
  });

  formatGroupedTest = new DTest('formatGroupedTest', function(params) {
    const numberFormatter = new NumberFormatter();
    this.assertEquals(numberFormatter.formatGrouped(params.number), params.expected);
  }, function() {
    return [
      {number: 0, expected: '0'},
      {number: 73, expected: '73'},
      {number: 1075, expected: '1,075'},
      {number: 1148, expected: '1,148'},
      {number: 1234567, expected: '1,234,567'},
      {number: 1075.9, expected: '1,075'},
      {number: null, expected: '0'},
    ];
  });
}
