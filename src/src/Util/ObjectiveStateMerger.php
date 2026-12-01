<?php

namespace App\Util;

/**
 * Sanitises and merges a player's Performance Review state document.
 *
 * The document only grows: every timestamp keeps its earliest value, so merging
 * any number of device writes in any order gives the same result. The rules are
 * mirrored by the client (js/objectives/ObjectiveStateMerge.js) and both run the
 * fixtures in tests/fixtures/objective-merge-cases.json.
 *
 * Shape (see docs/performance-review-plan.md section 6.1):
 *   v  schema version (max)
 *   e  reset epoch: the document with the higher epoch replaces the other
 *   o  objective id => {a, c, d: timestamps; x: context captured at acquisition,
 *      kept whole; when two differ the smaller canonical JSON wins}
 *   j  journal entry id => {u, r: timestamps}
 *   f  feature id => timestamp
 *   s  sequence/trigger/fact/dialogue id => timestamp
 * Unknown keys are kept for forward compatibility.
 */
class ObjectiveStateMerger
{
    /** Largest accepted document, as encoded JSON. */
    public const int MAX_BYTES = 32768;

    /** Timestamps before this (2023-11-14) cannot be real and are dropped. */
    public const int MIN_TIMESTAMP = 1700000000000;

    /** Timestamps further ahead than this are clamped to now. */
    public const int MAX_CLOCK_AHEAD_MS = 86400000;

    private const string ID_PATTERN = '/^[a-z0-9][a-z0-9.-]{0,95}$/';
    private const string CONTEXT_KEY_PATTERN = '/^[A-Za-z0-9_]{1,32}$/';
    private const int MAX_CONTEXT_VALUES = 8;
    private const int MAX_STRING_LENGTH = 64;
    private const int MAX_UNKNOWN_DEPTH = 4;

    /** Fields of an objective entry that hold timestamps. */
    private const array OBJECTIVE_TIMESTAMPS = ['a', 'c', 'd'];

    /** Fields of a journal entry that hold timestamps. */
    private const array JOURNAL_TIMESTAMPS = ['u', 'r'];

    /** Sections that map an id to a timestamp. */
    private const array TIMESTAMP_SECTIONS = ['f', 's'];

    public static function emptyDocument(): array
    {
        return ['v' => 1, 'e' => 0];
    }

    /**
     * Returns a valid document built from whatever was given, dropping anything
     * malformed instead of rejecting the whole document, so one bad field or a
     * device with a wrong clock can still sync.
     */
    public static function sanitize(mixed $document, int $nowMs): array
    {
        $clean = self::emptyDocument();
        if (!self::isMap($document)) {
            return $clean;
        }

        if (self::isNonNegativeInt($document['v'] ?? null) && $document['v'] >= 1) {
            $clean['v'] = $document['v'];
        }
        if (self::isNonNegativeInt($document['e'] ?? null)) {
            $clean['e'] = $document['e'];
        }

        foreach ($document as $key => $value) {
            if ($key === 'v' || $key === 'e') {
                continue;
            }

            $section = match (true) {
                $key === 'o' => self::sanitizeEntries($value, $nowMs, self::OBJECTIVE_TIMESTAMPS, true),
                $key === 'j' => self::sanitizeEntries($value, $nowMs, self::JOURNAL_TIMESTAMPS, false),
                in_array($key, self::TIMESTAMP_SECTIONS, true) => self::sanitizeTimestampMap($value, $nowMs),
                default => self::sanitizeUnknown($value, 1),
            };

            if ($section !== null && is_string($key) && preg_match(self::CONTEXT_KEY_PATTERN, $key)) {
                $clean[$key] = $section;
            }
        }

        return $clean;
    }

    /**
     * Merges two sanitised documents. Commutative, associative and idempotent.
     */
    public static function merge(array $a, array $b): array
    {
        $epochA = $a['e'] ?? 0;
        $epochB = $b['e'] ?? 0;
        if ($epochA !== $epochB) {
            return $epochA > $epochB ? $a : $b;
        }

        $merged = self::mergeMaps($a, $b, 0);
        $merged['v'] = max($a['v'] ?? 1, $b['v'] ?? 1);
        $merged['e'] = $epochA;

        if (isset($a['o'], $b['o'])) {
            foreach ($merged['o'] as $id => $entry) {
                $merged['o'][$id] = self::mergeObjectiveContext($a['o'][$id] ?? null, $b['o'][$id] ?? null, $entry);
            }
        }

        return $merged;
    }

    /**
     * JSON with sorted keys and every map as an object, so equal documents encode
     * identically (used for change detection and storage).
     */
    public static function encode(array $document): string
    {
        return json_encode(self::toCanonical($document), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    /**
     * The document as nested objects, for a JsonResponse (an empty map must stay {}).
     */
    public static function toCanonical(mixed $value): mixed
    {
        if (!is_array($value)) {
            return $value;
        }

        ksort($value, SORT_STRING);
        $object = new \stdClass();
        foreach ($value as $key => $child) {
            $object->{$key} = self::toCanonical($child);
        }

        return $object;
    }

    /**
     * Context is kept whole, never mixed key by key. When two devices captured
     * different context, the one with the smaller canonical JSON wins: any captured
     * context is valid, and a pure ordering keeps the merge associative.
     */
    private static function mergeObjectiveContext(?array $a, ?array $b, array $merged): array
    {
        $contextA = $a['x'] ?? null;
        $contextB = $b['x'] ?? null;
        if ($contextA === null || $contextB === null) {
            return $merged;
        }

        $merged['x'] = strcmp(self::encode($contextA), self::encode($contextB)) <= 0 ? $contextA : $contextB;

        return $merged;
    }

    private static function mergeMaps(array $a, array $b, int $depth): array
    {
        $merged = $a;
        foreach ($b as $key => $valueB) {
            $merged[$key] = array_key_exists($key, $a)
                ? self::mergeValues($a[$key], $valueB, $depth + 1)
                : $valueB;
        }

        return $merged;
    }

    private static function mergeValues(mixed $a, mixed $b, int $depth): mixed
    {
        if (is_int($a) && is_int($b)) {
            return min($a, $b);
        }
        if (is_array($a) && is_array($b)) {
            return self::mergeMaps($a, $b, $depth);
        }

        $encodedA = json_encode(self::toCanonical($a), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $encodedB = json_encode(self::toCanonical($b), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

        return strcmp($encodedA, $encodedB) <= 0 ? $a : $b;
    }

    private static function sanitizeEntries(mixed $section, int $nowMs, array $timestampFields, bool $allowContext): ?array
    {
        if (!self::isMap($section)) {
            return null;
        }

        $clean = [];
        foreach ($section as $id => $entry) {
            if (!self::isId($id) || !self::isMap($entry)) {
                continue;
            }

            $cleanEntry = [];
            foreach ($entry as $field => $value) {
                if (in_array($field, $timestampFields, true)) {
                    $timestamp = self::sanitizeTimestamp($value, $nowMs);
                    if ($timestamp !== null) {
                        $cleanEntry[$field] = $timestamp;
                    }
                } elseif ($field === 'x' && $allowContext) {
                    $context = self::sanitizeContext($value);
                    if ($context !== null) {
                        $cleanEntry['x'] = $context;
                    }
                } elseif (is_string($field) && preg_match(self::CONTEXT_KEY_PATTERN, $field)) {
                    $unknown = self::sanitizeUnknown($value, 3);
                    if ($unknown !== null) {
                        $cleanEntry[$field] = $unknown;
                    }
                }
            }

            if ($cleanEntry !== []) {
                $clean[$id] = $cleanEntry;
            }
        }

        return $clean;
    }

    private static function sanitizeTimestampMap(mixed $section, int $nowMs): ?array
    {
        if (!self::isMap($section)) {
            return null;
        }

        $clean = [];
        foreach ($section as $id => $value) {
            if (!self::isId($id)) {
                continue;
            }
            $timestamp = self::sanitizeTimestamp($value, $nowMs);
            if ($timestamp !== null) {
                $clean[$id] = $timestamp;
            }
        }

        return $clean;
    }

    private static function sanitizeTimestamp(mixed $value, int $nowMs): ?int
    {
        if (is_float($value) && floor($value) === $value && abs($value) < 9007199254740992) {
            $value = (int) $value;
        }
        if (!is_int($value) || $value < self::MIN_TIMESTAMP) {
            return null;
        }

        return $value > $nowMs + self::MAX_CLOCK_AHEAD_MS ? $nowMs : $value;
    }

    private static function sanitizeContext(mixed $context): ?array
    {
        if (!self::isMap($context) || count($context) > self::MAX_CONTEXT_VALUES) {
            return null;
        }

        $clean = [];
        foreach ($context as $key => $value) {
            if (!is_string($key) || !preg_match(self::CONTEXT_KEY_PATTERN, $key)) {
                continue;
            }
            if (is_string($value) && mb_strlen($value) <= self::MAX_STRING_LENGTH) {
                $clean[$key] = $value;
            } elseif (is_int($value) || is_bool($value) || $value === null) {
                $clean[$key] = $value;
            }
        }

        return $clean === [] ? null : $clean;
    }

    /**
     * Values under keys this version does not know: integers, short strings,
     * booleans and maps of those, so a newer client's data survives an older server.
     */
    private static function sanitizeUnknown(mixed $value, int $depth): mixed
    {
        if (is_int($value) || is_bool($value)) {
            return $value;
        }
        if (is_string($value)) {
            return mb_strlen($value) <= self::MAX_STRING_LENGTH ? $value : null;
        }
        if (!self::isMap($value) || $depth > self::MAX_UNKNOWN_DEPTH) {
            return null;
        }

        $clean = [];
        foreach ($value as $key => $child) {
            if (!self::isId($key)) {
                continue;
            }
            $child = self::sanitizeUnknown($child, $depth + 1);
            if ($child !== null) {
                $clean[$key] = $child;
            }
        }

        return $clean;
    }

    private static function isMap(mixed $value): bool
    {
        return is_array($value) && ($value === [] || !array_is_list($value));
    }

    /** json_decode turns all-digit object keys into integers, so accept those too. */
    private static function isId(mixed $key): bool
    {
        return (is_string($key) || is_int($key)) && preg_match(self::ID_PATTERN, (string) $key) === 1;
    }

    private static function isNonNegativeInt(mixed $value): bool
    {
        return is_int($value) && $value >= 0;
    }
}
