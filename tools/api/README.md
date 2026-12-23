# Catalog HTTP regression

API contracts: [public guild reads](public-guild-api.md) and
[incremental reads and the Daily Reset](incremental-reads.md).

## Fixture setup

Both runners read from one labelled, disposable structs-pg container and never
write to it. Create it from a structs-pg image whose pinned Sqitch target
includes the v0.24 plan, for example:

```bash
docker run -d --name structs-v022-pg --hostname structs-pg \
  --label structs.task=v022-integration -e POSTGRES_MEMORY_MB=512 \
  structs/structs-pg:latest
```

The fixtures need the v0.24 migrations. Older images deploy their pinned
migration target on start (`--hostname` lets the default `SQITCH_PG_CONNECTION`
reach itself). Images built for v0.24 migrate separately and require passwords,
so allow password-free connections to this disposable container only, then
migrate it:

```bash
docker exec structs-v022-pg sed -i '1i host all all samehost trust\nhost all structs_webapp samenet trust' /etc/postgresql/18/main/pg_hba.conf
docker exec -u postgres structs-v022-pg psql -h /var/run/postgresql -U postgres -c 'SELECT pg_reload_conf()'
docker exec structs-v022-pg bash /src/scripts/database-migrate.sh
```

Confirm with `docker exec -u postgres structs-v022-pg psql -h /var/run/postgresql
-U postgres -d structs -Atc "SELECT to_regclass('structs.production_clock')"`.
The runners refuse a container without the `structs.task=v022-integration`
label. Set `STRUCTS_INTEGRATION_PG` to use a different container name.

The PHP runner needs any image built from this repository's Dockerfile for its PHP
runtime; it mounts this checkout over the image source:

```bash
docker build -t structs-v022-webapp:local .
STRUCTS_PHP_TEST_IMAGE=structs-v022-webapp:local node tools/api/php-integration.cjs
```

The default tag is `structs-v022-webapp:ae4457e2`. These setup commands have not
been run end to end from a clean machine.

Run `node tools/api/catalog-http.cjs` from the webapp worktree once the
[fixture](#fixture-setup) container is ready. It requires
Docker, Node 22+, and the existing local `structs/structs-webapp:latest` and
`structs/structs-control:latest` images. This is a source/config integration check;
release-image reproducibility remains a separate packaging gate.

Set `STRUCTS_WEBAPP_TEST_IMAGE` to a locally built candidate image to run the same
checks against its packaged source and Apache configuration, without source mounts.

The runner clones that fixture into its own marked test database, starts isolated
Apache and control dev-proxy containers on random localhost ports, and exercises
the real authenticator, controllers, and restricted `structs_webapp` SQL role.
It mounts this worktree read-only and the same virtual-host config copied by the
Dockerfile. It does not use the live webapp source or database. Fixtures, containers,
and the temporary network are removed in `finally`. The source fixture is read only;
concurrent PHP and HTTP runs use different clones.

Checks include encoded IBC/factory slashes and colons, exact numeric balance order
and pagination, unchanged native/guild denomination paths, required authentication,
and refusal of invalid/double-encoded denomination parameters. Public signup
bootstrap and all approved guild reads are checked without a cookie or bearer token,
including encoded paths, HEAD, cross-origin response headers and protected device writes.
The public contract is documented in [public-guild-api.md](public-guild-api.md). The proxy uses its
packaged source, not a live-mounted control checkout. A deployed upstream proxy must
also preserve the request path; this check does not certify another operator's proxy.

PHP manager and restricted-role catalog/ownership/valuation tests live in
`src/tests/CatalogEconomyTest.php` and `src/tests/LedgerManagerTest.php` and use
`INTEGRATION_DATABASE_URL` for the disposable Sqitch database.

## Required PHP integration run

Run `node tools/api/php-integration.cjs` from this worktree. It takes a logical
snapshot of the labelled, disposable `structs-v022-pg` fixture, restores a uniquely
named test database with Timescale's restore lifecycle, disables only that clone's
background jobs, runs the entire PHP suite with `--fail-on-skipped`, and drops its
own clone in `finally`. The source fixture and live guild database are not changed.
PHPUnit refuses an `INTEGRATION_DATABASE_URL` unless its actual database name starts
with `webapp_test_` and its `structs.test_fixture` setting is `disposable-v022`.
A normal unit-only run still skips database cases; it is not migration acceptance.

Registration proof/status and pending-consent POST requests share an IP token bucket
(12-request burst, one new request per two seconds) and an application-wide bucket
(60-request burst, ten per second). Symfony's filesystem cache and flock locks share
these budgets across this container's PHP workers. A 429 includes `Retry-After` and
`Cache-Control: no-store`. Configure shared cache/locks and trusted proxies explicitly
before multi-replica/public deployment; these application limits are not edge DoS
protection. The HTTP runner checks both Apache and the control proxy, including
untrusted forwarded-IP headers. No public production origin has been accepted yet.

## Influence reads

The influence API and both regression runners require the fixture schema through
`influence-player-history-read-20261111`, including the personal-history backfill
in `influence-grass-20261111`. Deploy that schema and its paired sync-state writer
before the API. The PHP and catalog HTTP runners cover contest standings,
paged scores, single/batch planet snapshots and inclusive block-height history. See
[the influence API contract](influence-api.md). The focused PHP run is:

```bash
STRUCTS_INTEGRATION_PG=YOUR_DISPOSABLE_FIXTURE \
STRUCTS_PHP_TEST_IMAGE=structs/structs-webapp:latest \
node tools/api/php-integration.cjs --filter 'Influence|ApiRouting'
```

The optional [guild-history benchmark](influence-history-benchmark.md) compares
the previous readers and current implementation on a two-million-block contest
with 3.6 million score changes. It validates balances against raw ledger sums and
records timings and query plans using its own disposable database clone.

The fixture must accept the disposable PHP/Apache containers' connections and
have run its schema migrations; merely starting a current structs-pg image does
not itself initialize its Sqitch schema. Keep those test-only connection settings
isolated from the live guild database.

The [grass assessment](influence-grass-assessment.md) describes the related schema,
sync-state and relay changes that publish complete influence updates.

Influence grass has an opt-in subscription-only consumer in
`src/js/framework/InfluenceStream.js`. Instantiate `InfluenceStream(connection,
exactSubject, {loadSnapshot, store, onSnapshot, onUpdate, onError})` and call
`start()`; call `stop()` when the view closes. `loadSnapshot` is required and uses
the API for initial loading, reconnects, detected gaps, or incomplete/corrupt
multipart frames. Healthy events update the store without additional API calls.
The consumer never publishes a NATS message or subscribes to reply inboxes.

The loader receives `{subject, reason, signal}` and returns
`{build_id, height, context, data, players?, history?}`. Use exact strings from API
metadata. Adapt current API data to the selected scope (for example, scores use
`data: {standings: response.data}`). Supply roster rows if maintaining a guild
roster. Optional history retains the API's `{opening, samples}` response object;
all contributing reads must have the same build and projected height, and the
history range must end at that height. Retry if those snapshots disagree.

The subscriber confirms its subscription before loading, then ignores queued
frames at/below the API snapshot height in the same build and rejects older
builds. Subsequent complete frames must form a contiguous scope sequence.
`historyBase` holds optional API history; `history` holds later sparse grass
deltas. A pushed replacement resets both and waits for its terminal history
segment. `historyReady` remains false for current-state-only loads until history
is explicitly loaded or a complete replacement arrives. No influence UI is added.

The authoritative event/deployment contract is in the sibling
`structs-pg/docs/influence-grass-20261111.md`. Run
`node tools/api/influence-stream.test.mjs` for multipart validation, duplicates,
guild changes, generation replacement and API handoff/reconnect/gap tests with
NATS publishing forbidden. The database/NATS integration fixture also enforces
publish-denied client credentials and subscription-denied relay credentials.
