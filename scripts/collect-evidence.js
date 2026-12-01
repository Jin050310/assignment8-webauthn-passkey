// 증거 수집: 시험용 소프트웨어 인증기로 배포 사이트(또는 내 PC 서버)에 요청하고 요청·응답을 기록한다.
//   node scripts/collect-evidence.js <사이트 주소> <기록 파일>
// 시험 계정 demo-a, demo-b 와 지어낸 자료가 실제로 만들어진다. 세션 값은 가려서 적는다.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createAuthenticator } from '../test/authenticator.js';

const [origin, output] = process.argv.slice(2);
if (!origin || !output) {
  console.error('사용법: node scripts/collect-evidence.js <사이트 주소> <기록 파일>');
  process.exit(1);
}
const config = { origin, rpID: new URL(origin).hostname };
const report = [
  '# 요청·응답 기록 (프로그램 수집)',
  '',
  `- 대상: ${origin}`,
  `- 수집 시각(UTC): ${new Date().toISOString()}`,
  '- 방법: `scripts/collect-evidence.js`. 실제 기기가 아니라 시험용 소프트웨어 인증기(`test/authenticator.js`)가 서명했다.',
  '- 계정 `demo-a`, `demo-b` 와 자료는 모두 지어낸 시험용이다.',
  '- 세션 값은 `(가림: 세션 이름)` 으로 바꿔 적었다. 같은 이름은 같은 값이다.',
];

const sessions = new Map(); // 토큰 -> 이름
const mask = (text) => {
  let out = text;
  for (const [token, name] of sessions) out = out.replaceAll(token, `(가림: ${name})`);
  return out;
};

function client(who) {
  const self = { who, cookie: '', logins: 0 };
  self.call = async (method, path, body, { headers = {}, note } = {}) => {
    const sent = {
      ...(method === 'GET' ? {} : { origin }),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(self.cookie ? { cookie: self.cookie } : {}),
      ...headers,
    };
    const response = await fetch(origin + path, { method, headers: sent, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json().catch(() => ({}));
    const set = response.headers.get('set-cookie');
    const lines = [`${method} ${path}`];
    if (sent.origin !== undefined && sent.origin !== origin) lines.push(`Origin: ${sent.origin}`);
    const usedCookie = sent.cookie;
    let setLine = '';
    if (set) {
      const pair = set.split(';')[0];
      const token = pair.slice(pair.indexOf('=') + 1);
      if (token) sessions.set(token, `${who} 세션 ${++self.logins}`);
      self.cookie = token ? pair : '';
      setLine = `Set-Cookie: ${set}`;
    }
    if (usedCookie) lines.push(`Cookie: ${usedCookie}`);
    if (body) lines.push(`요청: ${JSON.stringify(body)}`);
    lines.push(`응답 ${response.status}: ${JSON.stringify(data)}`);
    if (setLine) lines.push(setLine);
    report.push('', `**${who}**${note ? ` — ${note}` : ''}`, '```', mask(lines.join('\n')), '```');
    return { status: response.status, body: data };
  };
  return self;
}

const section = (title) => report.push('', `## ${title}`);
const checked = (text) => report.push('', `> 확인: ${text}`);

async function startSignup(c, username, passkeyName, note) {
  const o = await c.call('POST', '/api/register/options', { username, passkeyName }, { note });
  assert.equal(o.status, 200, `가입 시작 실패 (${username}): ${o.status} ${o.body.error}`);
  return o.body;
}

async function login(c, key, note, mutate) {
  const o = await c.call('POST', '/api/login/options', {}, { note: `${note} (챌린지 발급)` });
  assert.equal(o.status, 200);
  const request = { flowId: o.body.flowId, response: key.login(o.body.options) };
  mutate?.(request);
  const result = await c.call('POST', '/api/login/verify', request, { note: `${note} (서명 확인)` });
  return { request, result, challenge: o.body.options.challenge };
}

async function run() {
  const anon = client('로그인 안 한 방문자');
  const a = client('demo-a');
  const b = client('demo-b');

  section('1. 로그인하지 않은 직접 요청은 거절');
  for (const path of ['/api/me', '/api/private/items', '/api/passkeys']) {
    assert.equal((await anon.call('GET', path)).status, 401);
  }
  const forged = await anon.call('POST', '/api/login/options', {}, {
    headers: { origin: 'https://example.com' }, note: '다른 사이트에서 보낸 것처럼 한 요청',
  });
  assert.equal(forged.status, 403);
  checked('비공개 요청 401, 다른 출처 요청 403');

  section('2. 등록: 챌린지는 매번 다르고, 취소하면 저장하지 않으며, 개인키를 보내지 않는다');
  const first = await startSignup(a, 'demo-a', '시험 열쇠 1', '첫 번째 등록 시도');
  await a.call('POST', '/api/register/cancel', { flowId: first.flowId }, { note: '취소' });
  const keyA1 = createAuthenticator(config);
  const cancelled = await a.call('POST', '/api/register/verify',
    { flowId: first.flowId, response: keyA1.register(first.options) }, { note: '취소한 챌린지로 등록 시도' });
  assert.equal(cancelled.status, 400);
  const second = await startSignup(a, 'demo-a', '시험 열쇠 1', '두 번째 등록 시도');
  assert.notEqual(first.options.challenge, second.options.challenge);
  const registration = { flowId: second.flowId, response: keyA1.register(second.options) };
  assert.equal((await a.call('POST', '/api/register/verify', registration, { note: '등록 성공' })).status, 201);
  const reRegister = await anon.call('POST', '/api/register/verify', registration, { note: '같은 등록 요청을 다시 보냄' });
  assert.equal(reRegister.status, 400);
  checked('두 챌린지가 서로 다름. 취소하거나 이미 쓴 챌린지는 400. 등록 요청에는 clientDataJSON, attestationObject(공개키), transports 만 있고 개인키는 없음');

  const keyB = createAuthenticator(config);
  const bStart = await startSignup(b, 'demo-b', '시험 열쇠 B', 'demo-b 가입');
  assert.equal((await b.call('POST', '/api/register/verify',
    { flowId: bStart.flowId, response: keyB.register(bStart.options) }, { note: 'demo-b 등록 성공' })).status, 201);

  section('3. 두 계정에 서로 다른 비공개 자료 넣기');
  const aItems = [
    ['[가상] A의 독서 메모', '가상의 책 3권을 읽을 계획'],
    ['[가상] A의 장보기', '가상의 목록: 사과, 우유'],
    ['[가상] A의 운동 기록', '가상의 기록: 걷기 30분'],
  ];
  const bItems = [
    ['[가상] B의 영화 목록', '가상의 영화 2편'],
    ['[가상] B의 화분 관리', '가상의 일정: 주 2회 물 주기'],
  ];
  const ids = { a: [], b: [] };
  for (const [c, list, key] of [[a, aItems, 'a'], [b, bItems, 'b']]) {
    for (const [title, body] of list) {
      const r = await c.call('POST', '/api/private/items', { title, body });
      assert.equal(r.status, 201);
      ids[key].push(r.body.id);
    }
  }

  section('4. 서로의 자료에 접근하면 거절 (양방향), 상대 자료 수는 그대로');
  const userIds = {
    a: (await a.call('GET', '/api/me')).body.userId,
    b: (await b.call('GET', '/api/me')).body.userId,
  };
  for (const [me, mine, other, theirs] of [[a, 'a', b, 'b'], [b, 'b', a, 'a']]) {
    const before = (await other.call('GET', '/api/private/items', undefined, { note: '접근 시도 전 상대 자료' })).body.count;
    const item = ids[theirs][0];
    assert.equal((await me.call('GET', `/api/private/items/${item}`, undefined, { note: `${other.who} 자료 읽기 시도` })).status, 403);
    assert.equal((await me.call('GET', `/api/private/users/${userIds[theirs]}/items`, undefined, { note: `${other.who} 목록 읽기 시도` })).status, 403);
    assert.equal((await me.call('DELETE', `/api/private/items/${item}`, undefined, { note: `${other.who} 자료 삭제 시도` })).status, 403);
    const otherKey = (await other.call('GET', '/api/passkeys')).body.passkeys[0].id;
    assert.equal((await me.call('DELETE', `/api/passkeys/${otherKey}`, undefined, { note: `${other.who} 패스키 삭제 시도` })).status, 403);
    const named = await me.call('GET', `/api/private/items?userId=${userIds[theirs]}&user=${other.who}`, undefined,
      { note: '주소에 상대 계정을 적어 요청' });
    assert.equal(named.body.owner, me.who);
    const after = (await other.call('GET', '/api/private/items', undefined, { note: '접근 시도 후 상대 자료' })).body.count;
    assert.equal(after, before);
    checked(`${me.who} → ${other.who}: 읽기·목록·삭제·패스키 삭제 모두 403, 상대 계정을 적어도 내 자료만, ${other.who} 자료 수 ${before} → ${after}`);
  }

  section('5. 로그아웃하면 같은 세션 값은 거절');
  report.push('', '이 앱은 토큰이 아니라 **서버 세션**을 쓴다. 쿠키에는 무작위 값만 있고 서버 DB 에는 그 해시와 만료 시각을 둔다.');
  const saved = a.cookie;
  assert.equal((await a.call('GET', '/api/me', undefined, { note: '로그아웃 전' })).status, 200);
  await a.call('POST', '/api/logout', {});
  a.cookie = saved;
  assert.equal((await a.call('GET', '/api/me', undefined, { note: '로그아웃 후 같은 값으로 요청' })).status, 401);
  a.cookie = '';
  checked('같은 세션 값이 로그아웃 전 200, 후 401');

  section('6. 로그인: 성공과 실패, 챌린지 재사용');
  const ok = await login(a, keyA1, '정상 로그인');
  assert.equal(ok.result.status, 200);
  const replay = await anon.call('POST', '/api/login/verify', ok.request, { note: '성공했던 요청을 그대로 다시 보냄' });
  assert.deepEqual([replay.status, replay.body.error], [400, 'challenge_invalid']);
  const wrong = await login(client('demo-a (위조 시도)'), keyA1, '서명 1비트를 바꾼 로그인', (request) => {
    const bytes = Buffer.from(request.response.response.signature, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    request.response.response.signature = bytes.toString('base64url');
  });
  assert.equal(wrong.result.status, 401);
  assert.notEqual(ok.challenge, wrong.challenge);
  checked('정상 200, 재사용 400, 잘못된 서명 401, 챌린지는 매번 다름');

  section('7. 패스키 두 개, 하나 삭제 후 확인, 마지막 하나는 삭제 불가');
  const keyA2 = createAuthenticator(config);
  const add = await a.call('POST', '/api/passkeys/options', { passkeyName: '시험 열쇠 2' });
  assert.equal(add.status, 200);
  assert.equal((await a.call('POST', '/api/passkeys/verify',
    { flowId: add.body.flowId, response: keyA2.register(add.body.options) })).status, 201);
  assert.equal((await a.call('GET', '/api/passkeys', undefined, { note: '목록 (2개)' })).body.passkeys.length, 2);
  const removed = await a.call('DELETE', `/api/passkeys/${keyA1.id}`, undefined, { note: '시험 열쇠 1 삭제' });
  assert.equal(removed.status, 200);
  a.cookie = '';
  assert.equal((await login(a, keyA1, '삭제한 열쇠로 로그인')).result.status, 401);
  assert.equal((await login(a, keyA2, '남은 열쇠로 로그인')).result.status, 200);
  const last = await a.call('DELETE', `/api/passkeys/${keyA2.id}`, undefined, { note: '마지막 열쇠 삭제 시도' });
  assert.deepEqual([last.status, last.body.error], [409, 'last_passkey']);
  assert.equal((await a.call('GET', '/api/passkeys', undefined, { note: '목록 (1개)' })).body.passkeys.length, 1);
  checked('삭제한 열쇠 401, 남은 열쇠 200, 마지막 열쇠 삭제 409');

  await a.call('POST', '/api/logout', {}, { note: '마무리' });
  await b.call('POST', '/api/logout', {}, { note: '마무리' });
}

let failed = false;
try {
  await run();
  report.push('', '## 결과', '', '모든 확인 항목이 기대한 응답과 일치했다.');
} catch (e) {
  failed = true;
  report.push('', '## 결과', '', `중단: ${mask(String(e.message))}`);
  console.error('중단:', mask(String(e.message)));
}
const text = report.join('\n') + '\n';
for (const token of sessions.keys()) assert.ok(!text.includes(token), '세션 값이 기록에 남았다');
writeFileSync(output, text, 'utf8');
console.log(`${failed ? '실패' : '완료'}: ${output} (세션 ${sessions.size}개 가림)`);
process.exitCode = failed ? 1 : 0;
