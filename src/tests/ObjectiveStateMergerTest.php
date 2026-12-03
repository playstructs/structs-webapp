<?php

use App\Util\ObjectiveStateMerger;
use PHPUnit\Framework\TestCase;

/**
 * The merge must give one answer however devices' writes arrive, so besides the
 * shared fixtures this checks commutativity, associativity and idempotence across
 * every document the fixtures contain.
 */
class ObjectiveStateMergerTest extends TestCase
{
    private const int NOW_MS = 1764600000000;

    private static function fixtures(): array
    {
        return json_decode(
            file_get_contents(__DIR__ . '/fixtures/objective-merge-cases.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );
    }

    public static function mergeCaseProvider(): array
    {
        $cases = [];
        foreach (self::fixtures()['merge'] as $case) {
            $cases[$case['name']] = [$case['a'], $case['b'], $case['expected']];
        }

        return $cases;
    }

    public static function sanitizeCaseProvider(): array
    {
        $cases = [];
        foreach (self::fixtures()['sanitize'] as $case) {
            $cases[$case['name']] = [$case['input'], $case['expected']];
        }

        return $cases;
    }

    /**
     * @dataProvider mergeCaseProvider
     */
    public function testMergeCases(array $a, array $b, array $expected): void
    {
        $this->assertSame(ObjectiveStateMerger::encode($expected), ObjectiveStateMerger::encode(ObjectiveStateMerger::merge($a, $b)));
        $this->assertSame(ObjectiveStateMerger::encode($expected), ObjectiveStateMerger::encode(ObjectiveStateMerger::merge($b, $a)));
    }

    /**
     * @dataProvider sanitizeCaseProvider
     */
    public function testSanitizeCases(mixed $input, array $expected): void
    {
        $this->assertSame(
            ObjectiveStateMerger::encode($expected),
            ObjectiveStateMerger::encode(ObjectiveStateMerger::sanitize($input, self::NOW_MS))
        );
    }

    public function testMergeIsCommutativeAssociativeAndIdempotent(): void
    {
        $documents = [];
        foreach (self::fixtures()['merge'] as $case) {
            $documents[] = $case['a'];
            $documents[] = $case['b'];
        }

        foreach ($documents as $a) {
            $this->assertSame(ObjectiveStateMerger::encode($a), ObjectiveStateMerger::encode(ObjectiveStateMerger::merge($a, $a)));

            foreach ($documents as $b) {
                $this->assertSame(
                    ObjectiveStateMerger::encode(ObjectiveStateMerger::merge($a, $b)),
                    ObjectiveStateMerger::encode(ObjectiveStateMerger::merge($b, $a))
                );

                foreach ($documents as $c) {
                    $this->assertSame(
                        ObjectiveStateMerger::encode(ObjectiveStateMerger::merge(ObjectiveStateMerger::merge($a, $b), $c)),
                        ObjectiveStateMerger::encode(ObjectiveStateMerger::merge($a, ObjectiveStateMerger::merge($b, $c)))
                    );
                }
            }
        }
    }

    public function testSanitizedFixturesAreAlreadyClean(): void
    {
        foreach (self::fixtures()['merge'] as $case) {
            foreach (['a', 'b', 'expected'] as $side) {
                $this->assertSame(
                    ObjectiveStateMerger::encode($case[$side]),
                    ObjectiveStateMerger::encode(ObjectiveStateMerger::sanitize($case[$side], self::NOW_MS)),
                    "{$case['name']} ({$side}) must already be sanitised"
                );
            }
        }
    }

    public function testEncodingSortsKeysAndKeepsEmptyMapsAsObjects(): void
    {
        $this->assertSame(
            '{"e":0,"o":{},"s":{"a":1764600000000,"b":1764600000001},"v":1}',
            ObjectiveStateMerger::encode(['v' => 1, 's' => ['b' => 1764600000001, 'a' => 1764600000000], 'o' => [], 'e' => 0])
        );
    }
}
