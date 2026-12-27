<?php

namespace App\Constant;

class RegexPattern
{
    public const string ADDRESS = '/^[a-zA-Z0-9]+$/';

    public const string CODE = '/^[A-HJ-NP-Z2-9]{5}$/';

    /** A Matrix device id as MAS accepts it in a device scope. */
    public const string DEVICE_ID = '/^[A-Za-z0-9]{4,32}$/';

    /** A guild object id: type prefix 0, e.g. 0-5. */
    public const string GUILD_ID = '/^0-\d+$/D';

    public const string ID = '/^[a-zA-Z0-9\-]+$/';

    public const string INET = '/^([a-fA-F0-9]{0,4}(:[a-fA-F0-9]{0,4}){0,7})?(\d{1,3}(\.\d{1,3}){0,3}(\/\d{1,2})?)?$/';

    public const string INT = '/^[0-9]+$/';

    /** Composite game object id: type prefix + hyphen + numeric index (e.g. 5-123, 10-1) */
    public const string OBJECT_KEY = '/^\d+-\d+$/';

    /** Comma-separated object keys (batch reads), capped at BATCH_IDS_MAX entries. */
    public const string IDS = '/^(\d+-\d+)(,(\d+-\d+)){0,'
        . (PaginationLimits::BATCH_IDS_MAX - 1)
        . '}$/';

    /** Allowlisted column.direction order specs. */
    public const string ORDER = '/^[a-z_]+(\.(asc|desc))?$/';

    public const string PERMISSIONS = '/^[0-9]{1,8}$/';

    public const string PUBKEY = '/^[a-zA-Z0-9]+$/';

    public const string SEARCH_STRING = '/^[\p{L}0-9-_]{3,}$/';

    public const string SEARCH_STRING_FILTER = '/[^\p{L}0-9-_]+/';

    public const string SIGNATURE = '/^[a-zA-Z0-9]+$/';

    /** Canonical UUID, any version. */
    public const string UUID = '/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/';

    /** Cosmos SDK denomination grammar, also used by the two denomination routes. */
    public const string DENOM_ROUTE = '[a-zA-Z][a-zA-Z0-9/:._-]{2,127}';

    public const string DENOM = '~\A' . self::DENOM_ROUTE . '\z~';

    /** Alphanumeric, hyphen, underscore — attribute types, labels, etc. */
    public const string SLUG = '/^[a-zA-Z0-9_.-]+$/';

    /** Onboarding step key: dot-separated lower-case segments, e.g. tutorial.raid.inspect_defenses. */
    public const string STEP_KEY = '/^[a-z0-9_]+(\.[a-z0-9_]+)+$/';

    public const string USERNAME = '/^[\p{L}0-9-_]{3,20}$/';
}
