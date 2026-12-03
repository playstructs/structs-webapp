import {DTest, DTestSuite} from "../framework/DTestFramework";
import {NumberFormatter} from "../util/NumberFormatter";
import {ProgressBarComponent} from "../view_models/components/ProgressBarComponent";

/** Status bar power readout, gram amounts and the menu progress bar. */
export class ObjectivesFoundationTest extends DTestSuite {

  constructor() {
    super('ObjectivesFoundationTest');
  }

  formatPowerTest = new DTest('formatPowerTest', function(params) {
    const formatted = new NumberFormatter().formatPower(params.watts, params.signed ?? true);
    this.assertEquals(formatted.value, params.value);
    this.assertEquals(formatted.unit, params.unit);
  }, () => [
    {watts: 7630, value: '+7.63', unit: 'kw'},
    {watts: -7630, value: '-7.63', unit: 'kw'},
    {watts: 0, value: '+0', unit: 'w'},
    {watts: 999, value: '+999', unit: 'w'},
    {watts: 1000, value: '+1.00', unit: 'kw'},
    {watts: 7639, value: '+7.63', unit: 'kw'},
    {watts: 999999, value: '+999.99', unit: 'kw'},
    {watts: 1000000, value: '+1.00', unit: 'Mw'},
    {watts: 12345678901, value: '+12.34', unit: 'Gw'},
    {watts: '2500', value: '+2.50', unit: 'kw'},
    {watts: 2500, signed: false, value: '2.50', unit: 'kw'},
    {watts: null, value: '+0', unit: 'w'},
  ]);

  formatMassTest = new DTest('formatMassTest', function(params) {
    const formatted = new NumberFormatter().formatMass(params.grams, params.signed ?? false);
    this.assertEquals(`${formatted.value}${formatted.unit}`, params.expected);
  }, () => [
    {grams: 1, expected: '1g'},
    {grams: 999, expected: '999g'},
    {grams: 1000, expected: '1.00kg'},
    {grams: 1259, expected: '1.25kg'},
    {grams: 2500000, expected: '2.50Mg'},
    {grams: 90071992547409931n, expected: '90.07Pg'},
    {grams: 5, signed: true, expected: '+5g'},
  ]);

  formatPowerExactTest = new DTest('formatPowerExactTest', function(params) {
    this.assertEquals(new NumberFormatter().formatPowerExactHTML(params.watts), params.expected);
  }, () => [
    {watts: 6197, expected: '6,197<small class="sui-unit">w</small>'},
    {watts: 999, expected: '999<small class="sui-unit">w</small>'},
    {watts: '1234567', expected: '1,234,567<small class="sui-unit">w</small>'},
    {watts: -2500, expected: '-2,500<small class="sui-unit">w</small>'},
    {watts: 0, expected: '0<small class="sui-unit">w</small>'},
  ]);

  progressBarPercentTest = new DTest('progressBarPercentTest', function(params) {
    this.assertEquals(ProgressBarComponent.percent(params.value, params.max), params.percent);
  }, () => [
    {value: 0, max: 1, percent: 0},
    {value: 1, max: 1, percent: 100},
    {value: 1, max: 3, percent: 33},
    {value: 5, max: 3, percent: 100},
    {value: 1, max: 0, percent: 0},
    {value: -1, max: 3, percent: 0},
  ]);

  progressBarMarkupTest = new DTest('progressBarMarkupTest', function() {
    this.assertEquals(
      ProgressBarComponent.renderHTML(0, 1, 'objective-progress'),
      '<div class="sui-progress-bar objective-progress" role="progressbar" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><div class="sui-progress-bar-fill" style="width: 0%"></div></div>'
    );
  });
}
