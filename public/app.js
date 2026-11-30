// 화면 동작. 비공개 내용은 서버가 보낸 것만 textContent 로 표시하고, 로그아웃하면 지운다.
const $ = (id) => document.getElementById(id);
const notice = (text) => { $('notice').textContent = text; };

// 초대 코드는 주소의 # 뒤에서 읽고 바로 지운다. # 뒤는 서버로 전송되지 않는다.
let inviteCode = null;
function takeInvite() {
  const match = location.hash.match(/^#invite=([A-Za-z0-9-]{1,40})$/);
  if (!match) return;
  inviteCode = match[1];
  history.replaceState(null, '', `${location.pathname}#private`);
  $('signup').hidden = false;
  $('private').scrollIntoView();
}

// ---- 화면 편의 기능: 밝은 화면, 현재 위치 표시, 읽기 막대, 맨 위로 ----
// localStorage 에는 화면 색 선택만 저장한다. 저장이 막혀 있어도 화면은 동작한다.
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme').textContent = theme === 'light' ? '🌙 어둡게' : '☀ 밝게';
}

function setupTheme() {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch {}
  setTheme(saved === 'light' ? 'light' : 'dark');
  $('theme').hidden = false;
  $('theme').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try { localStorage.setItem('theme', next); } catch {}
  });
}

function showPosition() {
  const root = document.documentElement;
  const max = root.scrollHeight - root.clientHeight;
  $('progress').style.transform = `scaleX(${max > 0 ? Math.min(window.scrollY / max, 1) : 0})`;
  $('to-top').hidden = window.scrollY < 300;

  const links = [...document.querySelectorAll('.nav-links a')];
  const target = (link) => $(link.hash.slice(1)).getBoundingClientRect();
  const line = document.querySelector('.navbar').offsetHeight + 24;
  let current = links.filter((link) => target(link).top <= line).pop();
  // 맨 아래에서는 위까지 올라오지 못하는 섹션이 있으므로, 누른 메뉴나 마지막 메뉴를 표시한다.
  if (max > 0 && window.scrollY >= max - 2) {
    current = links.find((link) => link.hash === location.hash && target(link).top >= 0) || links.at(-1);
  }
  for (const link of links) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

setupTheme();
window.addEventListener('scroll', showPosition, { passive: true });
window.addEventListener('resize', showPosition);
window.addEventListener('hashchange', showPosition);
// 로그인·로그아웃으로 문서 길이가 바뀔 때도 다시 계산한다.
new ResizeObserver(showPosition).observe(document.body);
showPosition();

// ---- base64url 변환 ----
const toBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toText = (buffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---- 서버 요청 ----
const LOGGED = /^\/api\/(register|login|logout|passkeys\/(options|verify))/;

function record(method, path, body, status, data) {
  if (!LOGGED.test(path) && !(method === 'DELETE' && path.startsWith('/api/passkeys/'))) return;
  const safe = body && body.inviteCode ? { ...body, inviteCode: '(가림)' } : body;
  $('log').textContent +=
    `${new Date().toISOString()}\n${method} ${path}\n` +
    (safe ? `요청: ${JSON.stringify(safe)}\n` : '') +
    `응답 ${status}: ${JSON.stringify(data)}\n\n`;
}

async function api(method, path, body) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  record(method, path, body, response.status, data);
  if (!response.ok) {
    if (response.status === 401 && data.error === 'unauthorized') showSignedOut();
    const error = new Error(data.message || `요청에 실패했습니다 (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

// ---- 패스키 ----
async function createPasskey(optionsPath, verifyPath, input) {
  const { flowId, options } = await api('POST', optionsPath, input);
  let credential;
  try {
    credential = await navigator.credentials.create({
      publicKey: {
        ...options,
        challenge: toBytes(options.challenge),
        user: { ...options.user, id: toBytes(options.user.id) },
        excludeCredentials: (options.excludeCredentials || []).map((c) => ({ ...c, id: toBytes(c.id) })),
      },
    });
  } catch (e) {
    await api('POST', '/api/register/cancel', { flowId }).catch(() => {});
    if (e.name === 'InvalidStateError') {
      throw new Error('이 인증기에는 이미 등록된 패스키가 있습니다. 다른 인증기를 선택하세요. 저장하지 않았습니다.');
    }
    throw new Error('패스키 등록이 취소되었거나 완료되지 않았습니다. 서버에 아무것도 저장하지 않았습니다.');
  }
  const r = credential.response;
  await api('POST', verifyPath, {
    flowId,
    response: {
      id: credential.id,
      rawId: toText(credential.rawId),
      type: credential.type,
      clientExtensionResults: credential.getClientExtensionResults(),
      response: {
        clientDataJSON: toText(r.clientDataJSON),
        attestationObject: toText(r.attestationObject),
        transports: r.getTransports ? r.getTransports() : [],
      },
    },
  });
}

async function login() {
  const { flowId, options } = await api('POST', '/api/login/options', {});
  let credential;
  try {
    credential = await navigator.credentials.get({
      publicKey: { ...options, challenge: toBytes(options.challenge), allowCredentials: [] },
    });
  } catch {
    throw new Error('로그인이 취소되었거나 완료되지 않았습니다.');
  }
  const r = credential.response;
  await api('POST', '/api/login/verify', {
    flowId,
    response: {
      id: credential.id,
      rawId: toText(credential.rawId),
      type: credential.type,
      clientExtensionResults: credential.getClientExtensionResults(),
      response: {
        clientDataJSON: toText(r.clientDataJSON),
        authenticatorData: toText(r.authenticatorData),
        signature: toText(r.signature),
        userHandle: r.userHandle ? toText(r.userHandle) : undefined,
      },
    },
  });
}

// ---- 화면 ----
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const date = (value) => (value ? new Date(value).toLocaleString('ko-KR') : '없음');

function showSignedOut() {
  $('signed-in').hidden = true;
  $('signed-out').hidden = false;
  // 비공개 내용은 화면에서 숨기는 데 그치지 않고 문서에서 지운다.
  for (const id of ['items', 'passkeys', 'who', 'user-id']) $(id).replaceChildren();
  for (const id of ['item-count', 'passkey-count']) $(id).textContent = '0';
  $('add-item').reset();
  $('add-passkey').reset();
}

function renderItems(items) {
  $('item-count').textContent = items.length;
  $('items').replaceChildren(
    ...items.map((item) => {
      const li = element('li');
      li.append(element('strong', item.title), element('p', item.body, 'body-text'));
      li.append(button('삭제', async () => {
        await api('DELETE', `/api/private/items/${item.id}`);
        await refresh();
      }));
      return li;
    }),
  );
}

function renderPasskeys(passkeys) {
  $('passkey-count').textContent = passkeys.length;
  $('passkeys').replaceChildren(
    ...passkeys.map((p) => {
      const li = element('li');
      li.append(
        element('strong', p.current ? `${p.name} (지금 로그인에 사용)` : p.name),
        element('p', `등록: ${date(p.createdAt)} · 마지막 사용: ${date(p.lastUsedAt)}`, 'hint'),
        element('p', `${p.backedUp ? '동기화되는 패스키' : '기기에만 있는 패스키'} · 연결 방식: ${p.transports.join(', ') || '알 수 없음'}`, 'hint'),
        element('code', `공개키: ${p.publicKey}`),
        element('br'),
        button('삭제', async () => {
          if (!confirm(`'${p.name}' 패스키를 삭제할까요?`)) return;
          const result = await api('DELETE', `/api/passkeys/${p.id}`);
          if (result.signedOut) {
            showSignedOut();
            notice('지금 사용하던 패스키를 삭제해 로그아웃했습니다. 남은 패스키로 로그인하세요.');
          } else {
            await refresh();
            notice('패스키를 삭제했습니다.');
          }
        }),
      );
      return li;
    }),
  );
}

async function refresh() {
  const me = await api('GET', '/api/me');
  const [items, keys] = await Promise.all([api('GET', '/api/private/items'), api('GET', '/api/passkeys')]);
  $('who').textContent = me.username;
  $('user-id').textContent = me.userId;
  renderItems(items.items);
  renderPasskeys(keys.passkeys);
  $('signed-out').hidden = true;
  $('signed-in').hidden = false;
}

// 한 번에 한 작업만 실행하고, 오류는 안내 문구로 보여준다.
let busy = false;
async function run(action) {
  if (busy) return;
  busy = true;
  notice('');
  try {
    await action();
  } catch (e) {
    notice(e.message);
  } finally {
    busy = false;
  }
}

function button(label, action) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', () => run(action));
  return node;
}

function onSubmit(id, action) {
  $(id).addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    run(() => action(form, Object.fromEntries(new FormData(form))));
  });
}

$('login').addEventListener('click', () => run(async () => {
  await login();
  await refresh();
  notice('로그인했습니다.');
}));

$('logout').addEventListener('click', () => run(async () => {
  await api('POST', '/api/logout', {});
  showSignedOut();
  notice('로그아웃했습니다.');
}));

onSubmit('signup', async (form, values) => {
  await createPasskey('/api/register/options', '/api/register/verify', { ...values, inviteCode });
  inviteCode = null;
  form.hidden = true;
  form.reset();
  await refresh();
  notice('계정과 패스키를 등록했습니다.');
});

onSubmit('add-passkey', async (form, values) => {
  await createPasskey('/api/passkeys/options', '/api/passkeys/verify', values);
  form.reset();
  await refresh();
  notice('패스키를 추가했습니다.');
});

onSubmit('add-item', async (form, values) => {
  await api('POST', '/api/private/items', values);
  form.reset();
  await refresh();
});

if (!window.PublicKeyCredential) notice('이 브라우저는 패스키를 지원하지 않습니다. 공개 영역은 그대로 볼 수 있습니다.');
window.addEventListener('hashchange', takeInvite);
takeInvite();
refresh().catch(() => {}); // 로그인하지 않았으면 401 이며 잠긴 화면을 유지한다.
