import {DTest, DTestSuite} from "../framework/DTestFramework";
import {encode, merge, sanitize} from "../objectives/ObjectiveStateMerge";
import fixtures from "../../tests/fixtures/objective-merge-cases.json";

const NOW_MS = 1764600000000;

/**
 * Runs the fixtures the PHP merger runs, so the browser and the server merge a
 * document the same way, plus the algebra every device relies on.
 */
export class ObjectiveStateMergeTest extends DTestSuite {

  constructor() {
    super('ObjectiveStateMergeTest');
  }

  mergeCasesTest = new DTest('mergeCasesTest', function(params) {
    this.assertEquals(encode(merge(params.a, params.b)), encode(params.expected));
    this.assertEquals(encode(merge(params.b, params.a)), encode(params.expected));
  }, () => fixtures.merge);

  sanitizeCasesTest = new DTest('sanitizeCasesTest', function(params) {
    this.assertEquals(encode(sanitize(params.input, NOW_MS)), encode(params.expected));
  }, () => fixtures.sanitize);

  mergeAlgebraTest = new DTest('mergeAlgebraTest', function() {
    const documents = fixtures.merge.flatMap(testCase => [testCase.a, testCase.b]);

    for (const a of documents) {
      this.assertEquals(encode(merge(a, a)), encode(a));
      for (const b of documents) {
        this.assertEquals(encode(merge(a, b)), encode(merge(b, a)));
        for (const c of documents) {
          this.assertEquals(encode(merge(merge(a, b), c)), encode(merge(a, merge(b, c))));
        }
      }
    }
  });

  encodingSortsKeysTest = new DTest('encodingSortsKeysTest', function() {
    this.assertEquals(
      encode({v: 1, s: {b: 1764600000001, a: 1764600000000}, o: {}, e: 0}),
      '{"e":0,"o":{},"s":{"a":1764600000000,"b":1764600000001},"v":1}'
    );
  });
}
