import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../lib/app.js';
import { loadConfig } from '../lib/config.js';
import { openLocal } from '../lib/db.js';
import { createInvite, hashCode, listInvites, normalizeCode, revokeInvite, MAX_LIVE } from '../lib/invite.js';
import { LIMITS } from '../lib/ratelimit.js';
import { createAuthenticator } from './authenticator.js';

let db, server, base, config;

before(async () => {
  db = await openLocal(); // 메모리 DB
  config = loadConfig({ PORT: '3999' });
  const app = createApp({ db, config });
  server = createServer(app);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await db.close();
});
beforeEach(async () => {
  await db.query('DELETE FROM rate_limits');
  await db.query('DELETE FROM invites');
});

function client() {
  let cookie = '';
  async function call(method, path, body, headers = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(method === 'GET' ? {} : { origin: config.origin }),
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    return { status: response.status, body: await response.json(), setCookie: set };
  }
  return { call, get cookie() { return cookie; }, set cookie(v) { cookie = v; } };
}

const invite = async () => (await createInvite(db, { issuedBy: 'test' })).code;
const authenticator = () => createAuthenticator(config);
const count = async (table) => (await db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

async function signup(username, c = client(), key = authenticator()) {
  const o = await c.call('POST', '/api/register/options', {
    inviteCode: await invite(), username, passkeyName: '첫 번째',
  });
  assert.equal(o.status, 200);
  const v = await c.call('POST', '/api/register/verify', { flowId: o.body.flowId, response: key.register(o.body.options) });
  assert.equal(v.status, 201);
  return { c, key };
}

async function addPasskey(c, name = '두 번째') {
  const key = authenticator();
  const o = await c.call('POST', '/api/passkeys/options', { passkeyName: name });
  const v = await c.call('POST', '/api/passkeys/verify', { flowId: o.body.flowId, response: key.register(o.body.options) });
  assert.equal(v.status, 201);
  return { key, options: o.body.options };
}

async function login(c, key, overrides, mutate) {
  const o = await c.call('POST', '/api/login/options', {});
  const request = { flowId: o.body.flowId, response: key.login(o.body.options, overrides) };
  mutate?.(request);
  return { request, result: await c.call('POST', '/api/login/verify', request), challenge: o.body.options.challenge };
}

test('로그인하지 않으면 모든 비공개 API 가 401', async () => {
  const c = client();
  const id = '00000000-0000-0000-0000-000000000000';
  for (const [method, path, body] of [
    ['GET', '/api/me'], ['GET', '/api/passkeys'], ['GET', '/api/private/items'],
    ['GET', `/api/private/items/${id}`], ['GET', `/api/private/users/${id}/items`],
    ['POST', '/api/private/items', { title: 'a', body: 'b' }], ['DELETE', `/api/private/items/${id}`],
    ['POST', '/api/passkeys/options', { passkeyName: 'a' }], ['POST', '/api/passkeys/verify', {}],
    ['DELETE', '/api/passkeys/abc'],
  ]) {
    assert.equal((await c.call(method, path, body)).status, 401, `${method} ${path}`);
  }
  c.cookie = 'session=forged';
  assert.equal((await c.call('GET', '/api/private/items')).status, 401);
});

test('등록: 챌린지는 매번 다르고, 공개키만 저장된다', async () => {
  const c = client();
  const input = { inviteCode: await invite(), username: 'regone', passkeyName: '노트북' };
  const a = await c.call('POST', '/api/register/options', input);
  const b = await c.call('POST', '/api/register/options', input);
  assert.notEqual(a.body.options.challenge, b.body.options.challenge);
  assert.equal(await count('users'), 0);
  const key = authenticator();
  const request = { flowId: a.body.flowId, response: key.register(a.body.options) };
  assert.equal((await c.call('POST', '/api/register/verify', request)).status, 201);
  const keys = await c.call('GET', '/api/passkeys');
  assert.equal(keys.body.passkeys[0].name, '노트북');
  assert.ok(keys.body.passkeys[0].publicKey.length > 80);
  assert.ok(keys.body.passkeys[0].createdAt);
  // 같은 챌린지 재사용
  const again = await c.call('POST', '/api/register/verify', request);
  assert.equal(again.body.error, 'challenge_invalid');
});

test('등록 취소: 챌린지를 지우고 계정, 패스키, 코드 사용이 남지 않는다', async () => {
  const c = client();
  const before = [await count('users'), await count('credentials')];
  const o = await c.call('POST', '/api/register/options', { inviteCode: await invite(), username: 'cancel', passkeyName: 'x' });
  await c.call('POST', '/api/register/cancel', { flowId: o.body.flowId });
  assert.deepEqual([await count('users'), await count('credentials')], before);
  const kept = await db.query('SELECT 1 FROM challenges WHERE flow_id = $1', [o.body.flowId]);
  assert.equal(kept.rows.length, 0);
  assert.equal((await listInvites(db))[0].status, '사용 가능');
});

test('초대 코드: 틀림, 만료, 사용됨, 취소는 같은 응답', async () => {
  const c = client();
  const attempt = (inviteCode) => c.call('POST', '/api/register/options', { inviteCode, username: 'nobody', passkeyName: 'x' });
  const expired = await invite();
  await db.query("UPDATE invites SET expires_at = now() - interval '1 second' WHERE code_hash = $1", [hashCode(normalizeCode(expired))]);
  const revoked = await createInvite(db, { issuedBy: 'test' });
  assert.equal(await revokeInvite(db, revoked.id), true);
  const used = await invite();
  await db.query('UPDATE invites SET used_at = now() WHERE code_hash = $1', [hashCode(normalizeCode(used))]);
  const responses = [];
  for (const code of ['AAAA-AAAA-AAAA', 'bad', undefined, expired, revoked.code, used]) responses.push(await attempt(code));
  for (const r of responses) assert.deepEqual([r.status, r.body], [403, responses[0].body]);
});

test('초대 코드: 해시만 저장, 헷갈리는 글자 없음, 살아 있는 개수 상한', async () => {
  const codes = [];
  for (let i = 0; i < MAX_LIVE; i++) codes.push(await invite());
  await assert.rejects(invite());
  for (const code of codes) assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const stored = JSON.stringify((await db.query('SELECT * FROM invites')).rows);
  for (const code of codes) assert.ok(!stored.includes(normalizeCode(code)));
});

test('초대 코드: 동시에 가입을 마쳐도 한 명만 성공하고, 실패한 가입은 코드를 쓰지 않는다', async () => {
  const code = await invite();
  const start = async (username) => {
    const c = client();
    const key = authenticator();
    const o = await c.call('POST', '/api/register/options', { inviteCode: code, username, passkeyName: 'x' });
    return { c, key, o };
  };
  // 서명 출처가 틀린 실패 가입 -> 코드는 남아 있어야 한다.
  const bad = await start('failed');
  const failed = await bad.c.call('POST', '/api/register/verify', {
    flowId: bad.o.body.flowId, response: bad.key.register(bad.o.body.options, { origin: 'https://evil.example' }),
  });
  assert.equal(failed.status, 400);
  assert.equal((await listInvites(db))[0].status, '사용 가능');

  const racers = await Promise.all(['racer1', 'racer2', 'racer3'].map(start));
  const results = await Promise.all(racers.map(({ c, key, o }) =>
    c.call('POST', '/api/register/verify', { flowId: o.body.flowId, response: key.register(o.body.options) })));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 403, 403]);
  const r = await db.query("SELECT count(*)::int AS n FROM users WHERE username LIKE 'racer%'");
  assert.equal(r.rows[0].n, 1);
  assert.ok((await listInvites(db))[0].used_by.startsWith('racer'));
});

test('가입 요청의 role, id 같은 값은 무시한다', async () => {
  const c = client();
  const key = authenticator();
  const forced = '11111111-1111-1111-1111-111111111111';
  const o = await c.call('POST', '/api/register/options', { inviteCode: await invite(), username: 'roleuser', passkeyName: 'x', role: 'admin', userId: forced });
  await c.call('POST', '/api/register/verify', { flowId: o.body.flowId, response: key.register(o.body.options), role: 'admin', userId: forced });
  const me = await c.call('GET', '/api/me');
  assert.notEqual(me.body.userId, forced);
  assert.equal(me.body.role, undefined);
});

test('로그인: 성공, 틀린 서명, 챌린지 재사용, 출처 위조, 사용자 확인 없음', async () => {
  const { key } = await signup('loginuser');
  const c = client();
  const ok = await login(c, key);
  assert.equal(ok.result.status, 200);
  assert.match(ok.result.setCookie, /HttpOnly; SameSite=Lax/);

  const replay = await client().call('POST', '/api/login/verify', ok.request);
  assert.deepEqual([replay.status, replay.body.error], [400, 'challenge_invalid']);

  const second = await login(client(), key);
  assert.notEqual(second.challenge, ok.challenge);

  const tampered = await login(client(), key, undefined, (request) => {
    const bytes = Buffer.from(request.response.response.signature, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    request.response.response.signature = bytes.toString('base64url');
  });
  assert.deepEqual([tampered.result.status, tampered.result.setCookie], [401, null]);

  // 같은 자격 증명 ID 에 다른 개인키로 서명
  const other = authenticator();
  const forged = await login(client(), other, undefined, (request) => {
    request.response.id = request.response.rawId = key.id;
    delete request.response.response.userHandle;
  });
  assert.equal(forged.result.status, 401);

  assert.equal((await login(client(), key, { origin: 'https://evil.example' })).result.status, 401);
  assert.equal((await login(client(), key, { flags: 0x01 })).result.status, 401);

  // 실패한 시도의 챌린지도 다시 쓸 수 없다.
  const retry = await client().call('POST', '/api/login/verify', tampered.request);
  assert.equal(retry.body.error, 'challenge_invalid');
});

test('로그아웃하면 같은 세션 값은 거절된다. DB 에는 해시만 있다', async () => {
  const { c } = await signup('logoutuser');
  const saved = c.cookie;
  const token = saved.split('=')[1];
  assert.equal(Buffer.from(token, 'base64url').length, 32);
  assert.ok(!JSON.stringify((await db.query('SELECT * FROM sessions')).rows).includes(token));
  assert.equal((await c.call('GET', '/api/me')).status, 200);
  await c.call('POST', '/api/logout', {});
  c.cookie = saved;
  assert.equal((await c.call('GET', '/api/me')).status, 401);
});

test('만료된 세션과 만료된 챌린지는 거절된다', async () => {
  const { c, key } = await signup('expiry');
  await db.query("UPDATE sessions SET expires_at = now() - interval '1 second'");
  assert.equal((await c.call('GET', '/api/me')).status, 401);
  const o = await c.call('POST', '/api/login/options', {});
  await db.query("UPDATE challenges SET expires_at = now() - interval '1 second'");
  const r = await c.call('POST', '/api/login/verify', { flowId: o.body.flowId, response: key.login(o.body.options) });
  assert.equal(r.body.error, 'challenge_invalid');
});

test('두 계정은 서로의 자료와 패스키에 접근할 수 없다', async () => {
  const a = await signup('alice');
  const b = await signup('bob');
  const aId = (await a.c.call('GET', '/api/me')).body.userId;
  const bId = (await b.c.call('GET', '/api/me')).body.userId;
  const aItem = (await a.c.call('POST', '/api/private/items', { title: 'A 메모', body: 'A 전용' })).body.id;
  const bItem = (await b.c.call('POST', '/api/private/items', { title: 'B 메모', body: 'B 전용' })).body.id;

  for (const [me, otherId, otherItem, other] of [[a, bId, bItem, b], [b, aId, aItem, a]]) {
    const before = (await other.c.call('GET', '/api/private/items')).body.count;
    assert.equal((await me.c.call('GET', `/api/private/items/${otherItem}`)).status, 403);
    assert.equal((await me.c.call('GET', `/api/private/users/${otherId}/items`)).status, 403);
    assert.equal((await me.c.call('DELETE', `/api/private/items/${otherItem}`)).status, 403);
    assert.equal((await other.c.call('GET', '/api/private/items')).body.count, before);
    const otherKey = (await other.c.call('GET', '/api/passkeys')).body.passkeys[0].id;
    assert.equal((await me.c.call('DELETE', `/api/passkeys/${otherKey}`)).status, 403);
    assert.equal((await other.c.call('GET', '/api/passkeys')).body.passkeys.length, 1);
  }
  // 다른 계정을 주소나 본문에 적어도 내 자료만
  const query = await a.c.call('GET', `/api/private/items?userId=${bId}&user=bob`);
  assert.deepEqual([query.body.owner, query.body.items.map((i) => i.title)], ['alice', ['A 메모']]);
  await a.c.call('POST', '/api/private/items', { title: '몰래', body: 'x', userId: bId });
  assert.equal((await b.c.call('GET', '/api/private/items')).body.count, 1);
});

test('패스키 두 개: 하나를 지우면 그 세션과 로그인은 막히고 남은 것은 된다. 마지막은 못 지운다', async () => {
  const { c, key: first } = await signup('twokeys');
  const { key: second, options } = await addPasskey(c);
  assert.deepEqual(options.excludeCredentials.map((x) => x.id), [first.id]);
  const firstSession = c.cookie;
  const c2 = client();
  assert.equal((await login(c2, second)).result.status, 200);

  const removed = await c2.call('DELETE', `/api/passkeys/${first.id}`);
  assert.deepEqual([removed.status, removed.body.signedOut], [200, false]);
  c.cookie = firstSession;
  assert.equal((await c.call('GET', '/api/me')).status, 401);
  assert.equal((await login(client(), first)).result.status, 401);
  assert.equal((await login(client(), second)).result.status, 200);

  const last = await c2.call('DELETE', `/api/passkeys/${second.id}`);
  assert.deepEqual([last.status, last.body.error], [409, 'last_passkey']);
});

test('패스키 두 개를 동시에 지워도 하나는 남는다', async () => {
  const { c, key: first } = await signup('parallel');
  const { key: second } = await addPasskey(c);
  const c2 = client();
  await login(c2, second);
  await Promise.all([c.call('DELETE', `/api/passkeys/${first.id}`), c2.call('DELETE', `/api/passkeys/${second.id}`)]);
  const r = await db.query("SELECT count(*)::int AS n FROM credentials c JOIN users u ON u.id = c.user_id WHERE username = 'parallel'");
  assert.equal(r.rows[0].n, 1);
});

test('CSRF: 출처가 없거나 다르면 상태 변경 거절, 위조 Host 는 영향 없음', async () => {
  const { c } = await signup('csrf');
  for (const origin of ['https://evil.example', '']) {
    const r = await c.call('POST', '/api/private/items', { title: 'a', body: 'b' }, { origin });
    assert.deepEqual([r.status, r.body.error], [403, 'bad_origin']);
  }
  const host = await c.call('POST', '/api/login/options', {}, { 'x-forwarded-host': 'evil.example' });
  assert.equal(host.body.options.rpId, 'localhost');
});

test('시도 제한: 위조한 IP 헤더로 우회할 수 없다', async () => {
  const statuses = [];
  for (let i = 0; i <= LIMITS.login.ip; i++) {
    const r = await client().call('POST', '/api/login/options', {}, {
      'x-forwarded-for': `10.0.0.${i}`, 'x-vercel-forwarded-for': `10.0.1.${i}`, 'cf-connecting-ip': `10.0.2.${i}`,
    });
    statuses.push(r.status);
  }
  assert.equal(statuses.filter((s) => s === 200).length, LIMITS.login.ip);
  assert.equal(statuses.at(-1), 429);
});

test('잘못된 입력은 500 이 아니라 4xx', async () => {
  const { c } = await signup('badinput');
  for (const [path, body] of [
    ['/api/private/items', { title: 'a\u0000', body: 'b' }], ['/api/private/items', { title: 'x'.repeat(61), body: 'b' }],
    ['/api/register/verify', { flowId: 5 }], ['/api/login/verify', {}],
  ]) {
    const r = await c.call('POST', path, body);
    assert.ok(r.status >= 400 && r.status < 500, `${path} ${r.status}`);
  }
  const o = await c.call('POST', '/api/login/options', {});
  const r = await c.call('POST', '/api/login/verify', { flowId: o.body.flowId, response: { id: 'a\u0000b' } });
  assert.ok(r.status >= 400 && r.status < 500, `nul id ${r.status}`);
});
