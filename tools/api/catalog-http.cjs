// Authenticated HTTP regression through disposable Apache and the control dev proxy.
// Uses only the named disposable Sqitch database; never the running guild database.
const {execFileSync} = require('node:child_process');
const {createHmac, randomBytes} = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const releaseImage = process.env.STRUCTS_WEBAPP_TEST_IMAGE;
const {createDisposableDatabase, FIXTURE_CONTAINER} = require('./DisposableDatabase.cjs');
const database = FIXTURE_CONTAINER;
let fixture;
const suffix = randomBytes(5).toString('hex');
const network = 'structs-v022-catalog-' + suffix;
const apache = network + '-apache';
const proxy = network + '-proxy';
const trustedApache = network + '-trusted-apache';
const secret = randomBytes(32).toString('hex');
const denoms = ['ualpha', 'uguild.0-990970', 'ibc/' + 'A'.repeat(64), 'factory/structs1issuer/token:one'];
const recoveryAddress = 'structs1avgyh77ycn997ja45q5q8ss8y9mr424jymd59f';
const balance = '1000000000000000000000000000000000000000000000000000000000000';
const activityTime = '2026-10-30T12:34:56.123456Z';
const activityDetail = JSON.parse(require('../proto/combat-v022.json').fixtures[4].event.attributes[0].value);
const docker = (args, input) => execFileSync('docker', args, {encoding: 'utf8', input, timeout: 60000, stdio: ['pipe', 'pipe', 'pipe']}).trim();
const sql = query => fixture.sql(query);
const port = name => docker(['port', name, '80/tcp']).split(':').pop();
const payload = Buffer.from(JSON.stringify({p: '1-990970', g: '0-990970', exp: Math.floor(Date.now()/1000)+600, jti: randomBytes(12).toString('hex')})).toString('base64url');
const token = payload + '.' + createHmac('sha256', secret).update('guild-bearer.' + payload).digest('base64url');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const request = (base, route, auth = true) => fetch(base + route, {headers: auth ? {Authorization: 'Bearer ' + token} : {}, redirect: 'manual', signal: AbortSignal.timeout(10000)});
async function ready(base) {
    for (let i=0; i<40; i++) {
        try {
            const response = await request(base, '/api/provider/denom/ualpha/page/1', false);
            if (response.status === 401) return;
        } catch (_) {}
        await pause(500);
    }
    throw new Error('HTTP service did not reach the existing authentication boundary: ' + base);
}
(async () => {
    let attached = false;
    try {
        assert.equal(docker(['inspect', '--format', '{{index .Config.Labels \"structs.task\"}}', database]), 'v022-integration');
        fixture = createDisposableDatabase();
        sql("BEGIN; INSERT INTO structs.guild(id,name,primary_reactor_id) VALUES ('0-990970','Public guild fixture','3-990970');\n" +
            "INSERT INTO structs.reactor(id,validator,guild_id) VALUES('3-990970','publicguildvalidator','0-990970');\n" +
            "INSERT INTO structs.guild_meta(id,this_infrastructure) VALUES('0-990970',false);\n" +
            "INSERT INTO structs.player(id,guild_id,primary_address) VALUES('1-990970','0-990970','cataloghttpprimary');\n" +
            `INSERT INTO structs.player_address(address,player_id,guild_id,status) VALUES('${recoveryAddress}','1-990970','0-990970','approved');\n` +
            denoms.map((denom, i) => `INSERT INTO structs.provider(id,owner,rate_amount,rate_denom) VALUES('9-${990970+i}','0-990970',1,'${denom}');\n` +
                `INSERT INTO structs.api_inventory(owner_type,owner_id,denom,balance) VALUES ('address','cataloghttpfirst','${denom}',${balance}),('address','cataloghttpsecond','${denom}',${balance}-1);`).join('\n') + '\nCOMMIT;');
        sql(`INSERT INTO structs.planet_activity(time,planet_id,seq,category,detail,block_height)
            VALUES('${activityTime}','2-990976',0,'struct_attack','${JSON.stringify(activityDetail).replace(/'/g,"''")}'::jsonb,3353001);`);
        // A finalized all-planets contest exercises the complete HTTP/DI path.
        sql(`INSERT INTO structs.influence_source_cursor VALUES('influence-http',1000,999,'h999');
            INSERT INTO structs.influence_membership_history(chain_id,player,height,phase,tx_index,event_index,guild,baseline) VALUES
            ('influence-http','1-990970',999,0,-1,0,'0-990970',true),
            ('influence-http','1-990971',999,0,-1,0,'0-990971',true);
            SELECT structs.influence_create_contest('influence-http',1000,1002,1,'single_sector');
            SELECT structs.influence_record_raid(
              '{"chain":"influence-http","height":1000,"hash":"h1000","time":"2026-11-11T22:00:00Z","phase":2,"tx_index":0,"event_index":0,"msg_index":0}',
              '{"attacker":"1-990970","defender":"1-990971","attacker_guild":"0-990970","defender_guild":"0-990971","planet":"2-990970","sector":0}');
            SELECT structs.influence_finish_block('influence-http',1000,'h1000');
            SELECT structs.influence_finish_block('influence-http',1001,'h1001');
            SELECT structs.influence_finish_block('influence-http',1002,'h1002');`);
        const contestId = sql("SELECT contest_id FROM structs.influence_contest WHERE chain_id='influence-http'");
        docker(['network', 'create', network]);
        docker(['network', 'connect', network, database]);
        attached = true;
        const startApache = (name, extraEnv = []) => docker(['run', '-d', '--name', name, '--platform', 'linux/amd64', '--network', network,
            ...(name === apache ? ['--network-alias', 'structs-webapp'] : []),
            '-p', '127.0.0.1::80', '-e', 'APP_ENV=prod', '-e', 'APP_DEBUG=0', '-e', 'APP_SECRET=' + secret,
            '-e', 'DATABASE_URL=postgresql://structs_webapp@' + database + ':5432/' + fixture.name + '?serverVersion=18',
            ...extraEnv.flatMap(value => ['-e', value]),
            '--tmpfs', '/src/var:rw,mode=1777',
            ...(releaseImage ? [] : ['-v', root + '/src:/src:ro',
                '-v', root + '/docker/apache/structs.conf:/etc/apache2/sites-available/000-default.conf:ro']),
            releaseImage || 'structs/structs-webapp:latest']);
        startApache(apache);
        const direct = 'http://127.0.0.1:' + port(apache);
        await ready(direct);
        docker(['run', '-d', '--name', proxy, '--platform', 'linux/amd64', '--network', network,
            '-p', '127.0.0.1::80', '-e', 'STRUCTS_CONTROL_MODE=dev', '-e', 'STRUCTS_DEV_PORT=80',
            '-e', 'STRUCTS_DEV_PROXY_TARGET=http://structs-webapp:80', 'structs/structs-control:latest']);
        const proxied = 'http://127.0.0.1:' + port(proxy);
        await ready(proxied);
        let checks = 0;
        for (const [surface, base] of [['apache', direct], ['control-dev-proxy', proxied]]) {
            const influence = `/api/influence/contests/${contestId}`;
            const influencePaths = [
                '/api/influence/contests?chain_id=influence-http&include_total=1',
                '/api/influence/contests/page/1?chain_id=influence-http&limit=1',
                influence, influence + '/standings?sector=0', influence + '/guilds/0-990970',
                influence + '/players/page/1?limit=1&include_total=1', influence + '/players/1-990970',
                influence + '/planets/2-990970', influence + '/planets?planet_ids=2-990970,2-999999',
                ...['/history?group_by=guild_sector', '/guilds/0-990970/history?group_by=sector',
                    '/players/1-990970/history?group_by=sector'].map(p => influence + p + '&start_height=1000&end_height=1002&bucket_blocks=1'),
            ];
            for (const route of influencePaths) {
                assert.equal((await request(base, route, false)).status, 401, surface + ' influence authentication');
                const response = await request(base, route);
                const body = await response.json();
                assert.equal(response.status, 200, surface + ' ' + route + ' ' + JSON.stringify(body));
                assert.equal(body.success, true);
                if (body.meta.contest_id) {
                    assert.equal(body.meta.contest_id, contestId);
                    assert.equal(body.meta.height, '1002');
                    assert.equal(body.meta.scoring_mode, 'single_sector');
                }
                if (route.includes('/history?')) {
                    assert.ok(body.data.samples.some(row => row.points === '300' && row.height === '1002'));
                }
                if (route.includes('/planets')) {
                    const planet = Array.isArray(body.data) ? body.data[0] : body.data;
                    assert.equal(planet.planet_id, '2-990970');
                    assert.equal(planet.exists, true);
                    assert.equal(planet.sector, 0);
                    assert.equal(planet.holder, '1-990970');
                    assert.equal(planet.holder_guild_id, '0-990970');
                    assert.equal(planet.latest_raid.height, '1000');
                    assert.deepEqual(planet.guild_coverage, [{guild_id:'0-990970', supporter_count:'1'}]);
                    if (Array.isArray(body.data)) {
                        assert.equal(body.data.length, 2);
                        assert.equal(body.data[1].planet_id, '2-999999');
                        assert.equal(body.data[1].exists, false);
                        assert.deepEqual(body.data[1].guild_coverage, []);
                    }
                }
                assert.match(response.headers.get('cache-control'), /no-store/);
                checks += 2;
            }
            for (const [suffix, expected] of [['/standings?sector[]=0',400], ['/players/1-990970?sector=44',400],
                ['/history?start_height=1002&end_height=1003',422], ['/players/1-999999',404],
                ['/planets',400], ['/planets?planet_ids[]=2-990970',400], ['/planets/1-990970',400]]) {
                const response = await request(base, influence + suffix);
                assert.equal(response.status, expected, surface + ' influence validation');
                assert.equal((await response.json()).success, false);
                checks++;
            }
            const eventPath = `/api/planet-activity/planet/2-990976/event/0?time=${encodeURIComponent(activityTime)}`;
            assert.equal((await request(base,eventPath,false)).status,401,surface+' exact activity remains authenticated');
            const activity = await request(base,eventPath);
            assert.equal(activity.status,200);assert.deepEqual((await activity.json()).data.detail,activityDetail);
            assert.equal((await request(base,'/api/planet-activity/planet/2-990976/event/0')).status,400);
            const missing = await request(base,eventPath.replace('123456','123457'));
            assert.equal(missing.status,200);assert.equal((await missing.json()).data,null);
            checks += 4;
            for (const [route, models] of [['/api/struct/type', []], ['/api/work/player/1-990970', ['work']],
                ['/api/production/player/1-990970', ['work']]]) {
                assert.equal((await request(base, route, false)).status, 401);
                const response = await request(base, route);
                assert.equal(response.status, 200, surface + ' stamped catalog/work read');
                const body = await response.json();
                assert.equal(body.success, true);
                assert.ok(Array.isArray(body.data));
                assert.equal(body.meta.api_contract, 'structs-api-v022-1');
                assert.deepEqual(body.meta.required_models, models);
                assert.match(response.headers.get('cache-control'), /\bno-(cache|store)\b|\bmax-age=0\b/);
                checks += 2;
            }
            for (const route of ['/api/player-address/player/1-990970', '/api/player-address/count/player/1-990970',
                '/api/player-address/cataloghttpprimary']) {
                assert.equal((await request(base, route, false)).status, 401);
                const owned = await request(base, route);
                assert.equal(owned.status, 200, surface + ' own private device read');
                assert.equal(owned.headers.get('cache-control').includes('no-store'), true);
                checks++;
            }
            for (const route of ['/api/player-address/player/1-990971', '/api/player-address/count/player/1-990971']) {
                assert.equal((await request(base, route)).status, 403, surface + ' refuses other player device data');
                checks++;
            }
            for (const [address, expected] of [['cataloghttpprimary', 201], ['cataloghttpother', 403]]) {
                const response = await fetch(base + '/api/player-address/meta', {method:'POST',
                    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
                    body:JSON.stringify({address,guild_id:'0-990970',user_agent:surface}),signal:AbortSignal.timeout(10000)});
                assert.equal(response.status, expected, surface + ' scoped private metadata write');
                checks++;
            }
            const device = await request(base, '/api/player-address/cataloghttpprimary');
            assert.equal((await device.json()).data.user_agent, surface, surface + ' metadata persisted under restricted role');
            checks++;
            // Signup bootstrap reads are deliberately public, including equivalent API paths.
            for (const prefix of surface === 'apache' ? ['/api/', '/api%2F', '/%61pi/'] : ['/api/', '/api%2F']) {
                for (const route of ['guild/this', 'setting', 'timestamp']) {
                    const response = await request(base, prefix + route, false);
                    assert.equal(response.status, 200, surface + ' public bootstrap ' + prefix + route);
                    assert.equal((await response.json()).success, true);
                    checks++;
                }
            }
            // Recovery must resolve the real mapped entity before a browser can sign in.
            for (const [guild,status,expected] of [['0-990970','approved',{player_id:'1-990970'}],
                ['0-990971','approved',null],['0-990970','pending',null]]) {
                sql(`UPDATE structs.player_address SET status='${status}' WHERE address='${recoveryAddress}';`);
                const response = await request(base, `/api/auth/player-address/${recoveryAddress}/guild/${guild}/player-id`, false);
                assert.equal(response.status,200,surface+' public recovery lookup');
                const body=await response.json();assert.equal(body.success,true);assert.deepEqual(body.data,expected);
                checks++;
            }
            sql(`UPDATE structs.player_address SET status='approved' WHERE address='${recoveryAddress}';`);
            const proof = await request(base, '/api/auth/player-address/invalid/player/1-1/proof', false);
            assert.equal(proof.status, 409, surface + ' registration context is public but validates its identity');
            assert.equal((await proof.json()).errors.proof_unavailable, 'Current registration proof is unavailable');
            assert.equal(proof.headers.get('cache-control').includes('no-store'), true);
            const pendingRoute = '/api/player-address/code/ZZZQQ?activation_id=11111111-1111-4111-8111-111111111111';
            assert.equal((await request(base, pendingRoute, false)).status, 401, surface + ' pending devices require authentication');
            const pending = await request(base, pendingRoute);
            assert.equal(pending.status, 200);
            assert.equal((await pending.json()).data, null);
            const registration = await request(base, '/api/auth/player-address/invalid/player/1-1/registration', false);
            assert.equal(registration.status, 400, surface + ' registration association is public but validates its identity');
            assert.equal(registration.headers.get('cache-control').includes('no-store'), true);
            assert.equal((await request(base, '/api/player-address/code/ZZZQQ')).status, 400, 'Issued instance is mandatory');
            assert.equal((await request(base, '/api/player-address/invalid/state', false)).status, 401, 'Device state is authenticated');
            assert.equal((await request(base, '/api/player-address/invalid/state')).status, 400);
            for (const auth of [false,true]) {
                const response = await fetch(base + '/api/player-address/permissions', {method:'PUT',
                    headers: {'Content-Type':'application/json',...(auth ? {Authorization:'Bearer '+token} : {})},
                    body:JSON.stringify({address:'structs19rl4cm2hmr8afy4kldpxz3fka4jguq0acpz60a',permissions:'0'}),
                    signal:AbortSignal.timeout(10000)});
                assert.equal(response.status,auth ? 410 : 401,'Permission writes require a chain transaction');
                if (auth) assert.equal((await response.json()).success,false);
            }
            checks += 9;
            const guildRoutes = ['guild/this', 'guild/name', 'guild/count', 'guild/directory', 'guild/0-990970',
                'guild/0-990970/name', 'guild/0-990970/members/count', 'guild/0-990970/power/stats',
                'guild/0-990970/roster', 'guild/0-990970/planet/complete/count'];
            for (const prefix of surface === 'apache' ? ['/api/', '/api%2F', '/%61pi/'] : ['/api/', '/api%2F']) {
                for (const route of guildRoutes) {
                    const response = await fetch(base + prefix + route, {
                        headers: {Origin: 'https://other-guild.example'}, credentials: 'omit',
                        redirect: 'manual', signal: AbortSignal.timeout(10000),
                    });
                    const text = await response.text();
                    assert.equal(response.status, 200, surface + ' public guild read ' + prefix + route + ' ' + text.slice(0, 300));
                    const body = JSON.parse(text);
                    assert.equal(body.success, true);
                    assert.equal(response.headers.get('access-control-allow-origin'), '*');
                    assert.equal(response.headers.get('access-control-allow-credentials'), null);
                    if (route === 'guild/0-990970') assert.equal(body.data.id, '0-990970');
                    if (route === 'guild/0-990970/name') assert.equal(body.data.name, 'Public guild fixture');
                    if (route === 'guild/0-990970/members/count') assert.equal(String(body.data.count), '1');
                    if (route === 'guild/0-990970/roster') assert.equal(body.data[0].id, '1-990970');
                    checks++;
                }
            }
            const head = await fetch(base + '/api/guild/0-990970', {method: 'HEAD', signal: AbortSignal.timeout(10000)});
            assert.equal(head.status, 200);
            assert.equal(head.headers.get('access-control-allow-origin'), '*');
            assert.equal(await head.text(), '');
            checks++;
            const preflight = await fetch(base + '/api/guild/0-990970/roster', {
                method: 'OPTIONS', headers: {Origin: 'https://other-guild.example',
                    'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'Content-Type'},
                signal: AbortSignal.timeout(10000),
            });
            assert.equal(preflight.status, 204);
            assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
            assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, HEAD');
            assert.match(preflight.headers.get('access-control-allow-headers'), /content-type/);
            assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
            assert.equal(await preflight.text(), '');
            checks++;
            for (const [route, method, headers] of [['guild/0-990970', 'POST', 'content-type'],
                ['guild/0-990970', 'GET', 'authorization'], ['player-address/meta', 'POST', 'content-type']]) {
                const response = await fetch(base + '/api/' + route, {
                    method: 'OPTIONS', headers: {Origin: 'https://other-guild.example',
                        'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': headers},
                    signal: AbortSignal.timeout(10000),
                });
                assert.ok(response.status >= 400, surface + ' excludes non-public preflights');
                assert.equal(response.headers.get('access-control-allow-origin'), null);
                checks++;
            }
            for (const prefix of surface === 'apache' ? ['/api/', '/api%2F', '/%61pi/'] : ['/api/', '/api%2F']) {
                const response = await fetch(base + prefix + 'player-address/meta', {
                    method: 'POST', headers: {'Content-Type': 'application/json', Origin: 'https://other-guild.example'},
                    body: '{}', signal: AbortSignal.timeout(10000),
                });
                assert.equal(response.status, 401, surface + ' device writes stay authenticated');
                assert.equal((await response.json()).errors.authentication_error, 'Login required');
                assert.equal(response.headers.get('access-control-allow-origin'), null);
                checks++;
            }
            for (let i=0; i<denoms.length; i++) {
                const denom = denoms[i];
                for (const resource of ['inventory', 'provider']) {
                    const route = `/api/${resource}/denom/${encodeURIComponent(denom)}/page/1?limit=1`;
                    const unauthorized = await request(base, route, false);
                    assert.equal(unauthorized.status, 401, surface + ' authentication ' + route);
                    assert.equal(unauthorized.headers.get('access-control-allow-origin'), null);
                    const response = await request(base, route);
                    const text = await response.text();
                    assert.equal(response.status, 200, surface + ' ' + route + ' ' + text.slice(0, 300));
                    const body = JSON.parse(text);
                    assert.equal(body.success, true);
                    assert.equal(body.data.length, 1);
                    assert.equal(body.data[0][resource === 'inventory' ? 'denom' : 'rate_denom'], denom);
                    if (resource === 'inventory') {
                        assert.equal(body.data[0].balance, balance);
                        const second = await request(base, `/api/inventory/denom/${encodeURIComponent(denom)}/page/2?limit=1`);
                        assert.equal(second.status, 200);
                        assert.equal((await second.json()).data[0].owner_id, 'cataloghttpsecond');
                    } else {
                        assert.equal(body.data[0].id, '9-' + (990970+i));
                    }
                    checks++;
                }
            }
            // The router/firewall decode once; authentication must use that same path.
            for (const route of surface === 'apache'
                ? ['/api%2Fprovider/denom/ualpha/page/1', '/%61pi/provider/denom/ualpha/page/1']
                : ['/api%2Fprovider/denom/ualpha/page/1']) {
                assert.equal((await request(base, route, false)).status, 401, surface + ' encoded API prefix needs authentication');
                assert.equal((await request(base, route)).status, 200, surface + ' authenticated encoded API prefix');
                checks++;
            }
            if (surface === 'control-dev-proxy') {
                // Its raw /api proxy prefix does not forward an encoded letter.
                // That URL serves the SPA shell, never unauthenticated API data.
                const response = await request(base, '/%61pi/provider/denom/ualpha/page/1', false);
                assert.equal(response.status, 200);
                assert.match(response.headers.get('content-type'), /^text\/html/);
                assert.match(await response.text(), /<!doctype html>/i);
                checks++;
            }
            for (const denom of ['ab', 'abc%252Fdef', 'abc%27def']) {
                const response = await request(base, `/api/provider/denom/${denom}/page/1`);
                assert.equal(response.status, 404, surface + ' rejects invalid or double-encoded denomination');
                checks++;
            }
            // The same shared limiter protects both public native-read routes.
            // Invalid fixture identities stop before the node; a burst must reach
            // 429 even if the sender rotates an untrusted forwarded-IP header.
            let limited = 0;
            for (let i = 0; i < 24; i++) {
                const route = i % 2 ? 'registration' : 'proof';
                const response = await fetch(`${base}/api/auth/player-address/invalid/player/1-1/${route}`, {
                    headers: {'X-Forwarded-For': `192.0.2.${i + 1}`}, signal: AbortSignal.timeout(10000)
                });
                assert.ok([400, 409, 429].includes(response.status), `${surface} registration limiter returned ${response.status}`);
                if (response.status === 429) {
                    limited++;
                    assert.ok(Number(response.headers.get('retry-after')) > 0);
                    assert.match(response.headers.get('cache-control'), /no-store/);
                    assert.equal((await response.json()).success, false);
                }
            }
            assert.ok(limited > 0, `${surface} registration burst must be limited`);
            checks++;
            console.log(JSON.stringify({surface, status: 'passed', denominations: denoms, checks}));
        }
        // Exercise the framework's deployed environment settings, not a test-only
        // Request::setTrustedProxies call. The host acts as this fixture's proxy.
        const gateway = docker(['network', 'inspect', '--format', '{{(index .IPAM.Config 0).Gateway}}', network]);
        startApache(trustedApache, ['SYMFONY_TRUSTED_PROXIES=' + gateway,
            'SYMFONY_TRUSTED_HEADERS=x-forwarded-for']);
        const trustedBase = 'http://127.0.0.1:' + port(trustedApache);
        await ready(trustedBase);
        const proofFor = client => fetch(trustedBase + '/api/auth/player-address/invalid/player/1-1/proof', {
            headers: {'X-Forwarded-For': client}, signal: AbortSignal.timeout(10000),
        });
        for (let i = 0; i < 12; i++) assert.equal((await proofFor('198.51.100.1')).status, 409);
        assert.equal((await proofFor('198.51.100.1')).status, 429);
        assert.equal((await proofFor('198.51.100.2')).status, 409, 'Independent client behind the same trusted proxy');
        assert.equal((await proofFor('203.0.113.9, 198.51.100.1')).status, 429, 'Forged earlier hop cannot reset the client budget');
        checks += 15;
        console.log(JSON.stringify({surface: 'configured-trusted-proxy', status: 'passed', checks}));
        console.log(JSON.stringify({status: 'passed', checks, authenticated: true, database,
            image:releaseImage || 'structs/structs-webapp:latest',sourceMounted:!releaseImage,liveStackChanged:false}));
    } catch (error) {
        for (const name of [apache, proxy, trustedApache]) {
            try { console.error(docker(['logs', '--tail', '12', name])); } catch (_) {}
        }
        throw error;
    } finally {
        for (const name of [proxy, apache, trustedApache]) { try { docker(['rm', '-f', name]); } catch (_) {} }
        try {
            if (attached) docker(['network', 'disconnect', network, database]);
            try { docker(['network', 'rm', network]); } catch (_) {}
        } finally {
            fixture?.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
