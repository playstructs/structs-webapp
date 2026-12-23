# Incremental catalog reads and the Daily Reset

Catalog lists that accept `updated_since` return rows whose stored value changed
after that time. The Daily Reset is the exception. The first block after midnight
UTC switches off every Extractor and Refinery that has not been turned on again,
and it does so without an event, so `updated_at` stays as it was.

These lists report the corrected value from that block on:

| Route | What the reset changes |
| --- | --- |
| `/api/struct-attribute/...` | `status` loses its online flag (4) |
| `/api/grid/...` | `structsLoad` drops by the power the rig was using |
| `/api/planet-attribute/...` | `oreMiningActiveQuantity`, `oreRefiningActiveQuantity`, `blockStartOreMine` and `blockStartOreRefine` drop to 0 |

A reader that keeps its own copy with `updated_since` or `after_id` will miss these
changes. Reload the lists above without either parameter once a block from the new
UTC day has been indexed, then carry on from the newest `updated_at` in that reload.
