# Matrix OIDC provider infrastructure handoff

The guild webapp can now act as an OpenID Connect identity provider. This
document is what the infrastructure team needs to point a Matrix Authentication
Service (MAS) deployment at it.

Players sign in to Matrix with the Structs identity they already have. No new
password, no second wallet signature, and no wallet material leaves the browser.

## What has to be true before this works

Three things, in order:

1. The `structs-pg` team has deployed the Sqitch changes described in
   [`matrix-oidc-database-handoff.md`](matrix-oidc-database-handoff.md).
2. The signing key exists on the webapp host and `OIDC_*` is configured.
3. `bin/console app:oidc:seed-client` has been run on the webapp.

Until `OIDC_ENABLED=true`, every `/oauth/*` route and the discovery document
return 404. That is the intended state for a guild that does not run chat.

## Deployment shapes

Three are supported. They differ in how many Matrix servers there are, and so in
how many clients get registered.

**A guild running its own webapp.** One issuer, one registered client, one
Matrix server. `bin/console app:oidc:seed-client` with no arguments does the
right thing: it reads the client from the environment and infers the guild from
whichever guild is flagged as this deployment's own infrastructure.

**Several guilds sharing one Matrix server.** One issuer, one registered client,
one Matrix server. Seed the client as above, then list the other guilds in
`OIDC_MAS_GUILD_IDS`:

```bash
OIDC_MAS_GUILD_IDS='0-5,0-14'
```

Players of every listed guild can then sign in through the client named by
`OIDC_MAS_CLIENT_ID`, and `/api/chat/room/ensure` makes fleet and planet rooms
for them. The guild the client was seeded with is always included. Nothing
changes in MAS or Synapse and the client does not need re-seeding; the list is
read from the environment, so it takes effect when the webapp restarts with it.

Sharing is safe for identities because the Matrix localpart is the chain player
ID, which is unique across guilds. The list is deliberately not derived from
`guild_meta`: a guild writes its own metadata, so naming this server there must
not be enough to be let in. Remove a guild from the list and its players can no
longer sign in; Matrix sessions they already hold are not ended.

**A shared, white-labeled webapp serving guilds with their own Matrix servers.**
One issuer, one signing key, and one registered client per guild — run the seed command once per
guild with explicit options. Each client is bound to a `guild_id` and can only
authenticate players of that guild, so a guild can have Matrix chat without
running the API infrastructure and without gaining any ability to mint
identities for another guild's players.

What is *not* supported is per-guild vanity issuers. A shared webapp is a single
issuer; every guild on it shares one `iss` value, one discovery document, and
one JWKS. If guilds need to appear as independent issuers, that is a separate
piece of work.

## Endpoints

Everything is served from the webapp's own origin.

| Purpose | URL |
|---|---|
| Issuer | `https://<webapp-host>` |
| Discovery | `https://<webapp-host>/.well-known/openid-configuration` |
| Authorization | `https://<webapp-host>/oauth/authorize` |
| Token | `https://<webapp-host>/oauth/token` |
| JWKS | `https://<webapp-host>/oauth/jwks` |
| Userinfo | `https://<webapp-host>/oauth/userinfo` |

MAS should read the discovery document rather than being configured with each
endpoint by hand. All of them are derived from `OIDC_ISSUER`, so a mismatch
there shows up as a single obvious failure instead of four subtle ones.

## What the provider supports

- Grant type: `authorization_code` only.
- PKCE: required, `S256` only. MAS is a confidential client and could skip PKCE
  under the spec; this provider rejects the request anyway.
- Refresh tokens: not issued. MAS re-runs the authorization code flow, which
  keeps every Matrix login gated on a live webapp session rather than on a
  long-lived token.
- ID token signing: RS256, key published at the JWKS endpoint with the `kid`
  from `OIDC_JWT_KEY_ID`.
- Scopes: `openid` and `profile`.
- Client authentication: `client_secret_post` or `client_secret_basic`.
- Dynamic client registration: not supported. Clients are seeded by an operator.

## Configuration to agree on

### Redirect URI

This is the one value that has to be confirmed against the actual MAS
deployment before anything will work. MAS builds its upstream callback as:

```
https://<mas-host>/upstream/callback/<provider-id>
```

where `<provider-id>` is the ULID MAS assigns to the upstream provider. It is
not knowable in advance, so the order of operations is:

1. Create the upstream OAuth2 provider in MAS.
2. Read the callback URL MAS reports for it.
3. Register it on the webapp — either by setting `OIDC_MAS_REDIRECT_URI` and
   running `bin/console app:oidc:seed-client`, or by passing it explicitly:

```bash
bin/console app:oidc:seed-client \
    --client-id=matrix-guild-alpha \
    --guild-id=0-7 \
    --redirect-uri=https://auth.alpha.example/upstream/callback/01JBX... \
    --secret="$MAS_CLIENT_SECRET"
```

Repeat step 3 per Matrix server on a shared webapp. Each one needs its own
`--client-id` and its own secret; reusing either would let one guild's MAS
present as another's.

Matching is exact — scheme, host, port, path, and trailing slash. A near miss is
rejected outright rather than redirected, which is what stops the provider being
usable as an open redirect. Expect the first attempt to fail on a trailing slash
and check that before looking anywhere else.

### Environment variables

Set on the guild webapp:

| Variable | Value |
|---|---|
| `OIDC_ENABLED` | `true` |
| `OIDC_ISSUER` | `https://<webapp-host>`, no trailing slash |
| `OIDC_MAS_CLIENT_ID` | default client id; ignored when `--client-id` is passed |
| `OIDC_MAS_GUILD_IDS` | comma-separated guilds that share the default client's Matrix server; empty means only the guild it was seeded with |
| `OIDC_MAS_CLIENT_SECRET` | default secret; ignored when `--secret` is passed |
| `OIDC_MAS_REDIRECT_URI` | default callback; ignored when `--redirect-uri` is passed |
| `OIDC_JWT_PRIVATE_KEY_PATH` | path to the mounted private key |
| `OIDC_JWT_PUBLIC_KEY_PATH` | path to the mounted public key |
| `OIDC_JWT_KEY_ID` | stable key identifier, e.g. `structs-oidc-1` |
| `OIDC_ENCRYPTION_KEY` | 32-byte base64 value printed by the key command |

### Secrets and where they live

Three secrets, none of which belong in the repository or in Postgres:

- **Client secret.** Generate it (`openssl rand -base64 32`), give the same value
  to MAS and to `OIDC_MAS_CLIENT_SECRET`. The webapp stores only a
  `password_hash` digest in `structs.oidc_client`.
- **Signing key.** Generated by `bin/console app:oidc:generate-key`, written to
  `config/oidc/`, which is gitignored. Mount it as a deployment secret so every
  webapp replica serves an identical JWKS. Two replicas with different keys
  produce intermittent signature failures that look like a MAS bug. The command
  is normally run as root while PHP-FPM runs as `www-data`, so it hands the keys
  and their directory to `www-data` after writing them; pass `--owner` if the web
  server runs as someone else, and read the warning it prints if it could not.
- **Encryption key.** Printed once by the same command and never written to
  disk. It encrypts authorization code envelopes; rotating it invalidates codes
  currently in flight, which is a sub-second window, but does not invalidate
  issued tokens.

Rotating the signing key invalidates every token it signed, including live
Matrix sessions. Rotating the client secret requires updating MAS and re-running
the seed command.

## Claims contract

### `sub` is the chain player ID

`sub` is `structs.player.id` — a value like `1-42`. It is immutable, which
matters because MAS turns it into a Matrix localpart and a localpart can never
change once rooms reference it.

The obvious alternative, the player's primary wallet address, was rejected: a
player can rotate it on chain, and a rotated address would orphan their entire
Matrix history. The address is published as a descriptive claim instead.

By default the Matrix ID becomes `@1-42:<guild-host>`. If a friendlier form is
wanted, do it with a MAS localpart template such as `player_{{ user.sub }}`,
not by changing `sub`.

### Claims

Present in the ID token and at the userinfo endpoint:

| Claim | Source | Notes |
|---|---|---|
| `sub` | `player.id` | always present, immutable |
| `preferred_username` | `player.username` | omitted when unset; players may change it |
| `name` | `player.username` | same value, for clients that read `name` |
| `picture` | `player.pfp` | omitted when unset |
| `guild_id` | `player.guild_id` | the player's own guild, always one the client serves |
| `primary_address` | `player.primary_address` | descriptive only, never identifying |

Everything except `sub` requires the `profile` scope, and everything except
`sub` may be absent or may change. Do not key anything on them.

The ID token also carries `iss`, `aud`, `exp`, `iat`, and the `nonce` from the
authorization request.

## Who is allowed to sign in

A code is issued only when the player, at that moment:

- has a live webapp session established by a Cosmos signature login;
- signed in to a guild the requesting client serves: the one it is registered
  for, or one listed in `OIDC_MAS_GUILD_IDS` if it is the default client;
- is a member of that guild; and
- holds at least one `structs.player_address` row with status `approved` there.

The second and third conditions are separate on purpose. Guild membership alone
is not enough — a session established against Guild B cannot authorise a login to
Guild A's chat even for a player who belongs to both, because the session is the
only evidence of which identity the player intended to use.

Losing any of these stops new logins immediately. A revoked device also fails at
the userinfo endpoint, so an existing Matrix session stops being able to refresh
identity rather than persisting silently. Access tokens themselves live one hour
and are not revoked retroactively on revocation of an address.

## What a player experiences

Element sends the browser to `/oauth/authorize`.

If a webapp session cookie is present, the player is redirected straight back to
Matrix. They see a flash of a redirect and nothing else.

If not, the request is parked server-side and the browser is sent to the game at
`/?oidc=<request_id>`. The SPA keeps the player's wallet in local storage, so it
signs them back in during its normal boot and then returns to `/oauth/resume`,
which completes the original request. Still no prompt.

Only a genuinely new browser profile — no cookie and no local storage — needs
the existing recovery-key flow. After that completes, the same resume path runs.

Parked requests expire after ten minutes.

If cookies are blocked for the site, `/oauth/resume` answers with a plain-text
explanation rather than bouncing the browser back into the SPA. That is the
symptom to look for when a player reports a login that "just keeps loading".

### Signing in from a third-party web client

A client hosted on another origin cannot set the guild's session cookie from
JavaScript, and a cookie set during a cross-site `fetch` is increasingly
refused by browsers. For that case `/api/auth/login` also accepts a plain HTML
form post, so the client can open a popup and submit the signed login as a
top-level navigation in the guild's own window:

```html
<form method="POST" action="https://<webapp-host>/api/auth/login" target="structs-login">
  <input type="hidden" name="address"        value="structs1...">
  <input type="hidden" name="pubkey"         value="02...">
  <input type="hidden" name="signature"      value="...">
  <input type="hidden" name="guild_id"       value="0-7">
  <input type="hidden" name="unix_timestamp" value="1787928562">
  <input type="hidden" name="continue"       value="https://<mas-host>/authorize?client_id=...">
</form>
```

The fields, the `LOGIN_GUILD{guild}ADDRESS{addr}DATETIME{ts}` message, and the
signature check are exactly those of the JSON login. On success the session
cookie is set and the reply is `302` to `continue`; from there MAS calls
`/oauth/authorize`, which sees the session and returns the code to MAS without
the `/?oidc=` detour or `/oauth/resume`. On failure the reply is the usual JSON
error, never a redirect.

`continue` is optional and is not an open redirect: it is accepted only when its
origin (scheme, host, port) matches a redirect URI registered for an enabled OIDC
client that serves the `guild_id` being logged in to — in practice, the MAS that
guild uses.
Anything else is refused with `400` and `continue_not_allowed`, before the
signature is checked and before any cookie is set. A guild with
`OIDC_ENABLED=false` refuses every `continue`.

Nothing in MAS, Synapse or CORS changes for this path.

### Signing in with no browser round trip: `POST /api/auth/matrix`

A web client that would rather not open a popup at all can hand the webapp the
same wallet-signed login and get a Matrix session back in the JSON reply. No
cookie, redirect or popup reaches the browser. The webapp runs the MAS sign-in
chain itself, in the role of a native app: it starts an authorization at MAS,
follows each redirect by hand with its own cookie jar, serves the hop onto its
own `/oauth/authorize` in-process with a session for the player, answers MAS's
consent page if one is shown, reads the code off the loopback redirect without
visiting it, exchanges it for tokens, and confirms with the homeserver's
`whoami` that the account is `@<player_id>:<server_name>`.

```json
POST /api/auth/matrix
Content-Type: application/json

{
  "address": "structs1…", "pubkey": "02…", "signature": "…",
  "guild_id": "0-5", "unix_timestamp": 1760000000,
  "device_id": "K3J9QX2M7A"
}
```

`device_id` is optional (`[A-Za-z0-9]{4,32}`); one is generated when absent.
Reusing the browser's own id keeps repeat sign-ins from piling up devices.

```json
200
{
  "success": true, "errors": [],
  "data": {
    "user_id": "@1-194:matrix.beta.playstructs.com",
    "device_id": "K3J9QX2M7A",
    "access_token": "mat_…", "refresh_token": "mar_…", "expires_in": 300,
    "client_id": "<public MAS client id>",
    "token_endpoint": "https://<mas-host>/oauth2/token",
    "revocation_endpoint": "https://<mas-host>/oauth2/revoke"
  }
}
```

The client is public, so the browser refreshes and revokes at MAS directly with
that `client_id`. Every reply carries `Cache-Control: no-store`. Tokens and
codes are never logged; a failed chain logs only the step and a status code.

Checks, in order, and what each refuses with:

| Status | Key | When |
|---|---|---|
| 503 | `matrix_not_configured` | the variables below are not all set |
| 400 | `*_required` / `invalid_request_content` / constraint message | a missing or bad field |
| 429 | `rate_limited` (+ `Retry-After`) | more than 12 attempts per address or 60 per IP in 10 minutes |
| 401 | `timestamp_expired` | `unix_timestamp` older than 600 s |
| 401 | `signature_validation_failed` | the signature does not verify |
| 502 | `signature_validation_unavailable` | structsd could not be asked |
| 403 | `not_guild_member` | the guild is not served by the MAS registered here (see `OIDC_MAS_GUILD_IDS`), the address is not approved for the guild, or the player is not an eligible member (the `/oauth/userinfo` rule) |
| 401 | `signature_reused` | the same signature already produced a session; each is single-use for its 600 s |
| 502 | `matrix_unavailable` | MAS or the homeserver failed; the message names the step: `authorize`, `guild_authorize`, `consent`, `callback`, `token`, `whoami` |

A `guild_authorize` failure means this webapp's own `/oauth/authorize` refused
the player: the log line carries the OAuth error and hint. A `whoami` failure
with "expected @…" means MAS maps the player to a different localpart; this
route requires the localpart to be the player id, so a MAS `localpart_template`
other than the default is not compatible with it.

#### Setting it up

Once per MAS, register the public client and record the id:

```bash
bin/console app:matrix:register-client
#  → Set MATRIX_SIGNIN_CLIENT_ID='01J…' on the webapp.
```

That registers a `native`, `token_endpoint_auth_method: none` client with the
loopback redirect URI `http://127.0.0.1:47411/guild/matrix/callback`. Nothing
listens there; MAS only needs it to be registered. MAS must allow dynamic
client registration for that to work; otherwise register the same client in
MAS config by hand and set the id.

| Variable | Value |
|---|---|
| `MATRIX_MAS_ISSUER` | `https://<mas-host>`; defaults to the origin of `OIDC_MAS_REDIRECT_URI` |
| `MATRIX_SIGNIN_CLIENT_ID` | the id printed by `app:matrix:register-client` |
| `MATRIX_SIGNIN_REDIRECT_URI` | only if the client was registered with a different loopback URI |
| `MATRIX_SERVER_NAME` | already set for chat rooms; used to check `whoami` |
| `SYNAPSE_CLIENT_URL` | already set for chat rooms; where `whoami` is asked |

The OIDC provider must be enabled and seeded as above: MAS still signs the
player in through `/oauth/authorize`, just with this server as the browser.
The webapp must be able to reach the MAS issuer over the network; it never
needs to reach itself.

Attempt counters and used signatures live in the app cache. On a deployment
with several webapp replicas and no shared cache they are per replica, which
still bounds the rate and still refuses a replay on the replica that saw the
original.

## Verifying a deployment

```bash
# The provider is enabled and the issuer matches what MAS expects
curl -s https://<webapp-host>/.well-known/openid-configuration | jq .issuer

# The signing key is published
curl -s https://<webapp-host>/oauth/jwks | jq '.keys[0] | {kty, alg, kid}'
```

A 404 from either means `OIDC_ENABLED` is not `true`. A 500 from the JWKS
endpoint means the key is missing or unreadable at the configured path.

Then run one real login from Element and confirm the resulting Matrix ID
localpart is the player's chain ID.

## Failures seen in the field

Both of these were hit during the first real bring-up (crew.oh.energy,
2026-08-28) and are fixed in the webapp. They are recorded because the symptoms
point away from the cause.

### `invalid claim "exp"` on the upstream callback

MAS logs `mas_axum_utils::fancy_error: invalid claim "exp"` and returns 500 from
`/upstream/callback/<provider-id>`, after the wallet login has already succeeded.

MAS (`openidconnect-rs`) requires JWT NumericDate claims to be whole seconds.
`lcobucci/jwt` serialises `DateTimeImmutable` with microseconds by default, which
produced `"exp": 1787932162.571061` and was rejected. The provider now formats
date claims as integer Unix timestamps.

To confirm on a running deployment, decode the middle segment of a fresh
`id_token` and check that `iat` and `exp` have no decimal point.

### 500 from `/oauth/authorize` with an unreadable key

```
LogicException: Key path "file:///src/config/oidc/private.key" does not exist or is not readable
```

The keypair was generated by root and left as `root:root 0600`, so PHP-FPM
running as `www-data` could not read it. `app:oidc:generate-key` now transfers
ownership itself. On a deployment whose keys predate that change:

```bash
chown www-data:www-data config/oidc config/oidc/private.key config/oidc/public.key
chmod 750 config/oidc && chmod 640 config/oidc/private.key && chmod 644 config/oidc/public.key
```

The directory matters as much as the files — a `root:root 0750` directory blocks
traversal no matter who owns the key inside it.
