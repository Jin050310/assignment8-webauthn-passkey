// 등록 · 로그인 · 로그아웃 흐름
import { randomBytes, randomUUID } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { HttpError, readJson, send } from '../http.js';
import { consumeInvite, hashCode, isLive, normalizeCode } from '../invite.js';
import { clientIp, rateLimit } from '../ratelimit.js';
import { endSession, requireUser, startSession } from '../session.js';
import { cleanText } from '../validate.js';

const MAX_PASSKEYS = 5;
// 챌린지 번호와 자격 증명 ID 는 base64url 문자만 받는다.
const isId = (value, max) => typeof value === 'string' && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value);
const badInvite = () => new HttpError(403, 'invalid_invite', '초대 코드를 확인해 주세요.');
const badChallenge = () => new HttpError(400, 'challenge_invalid', '챌린지가 없거나, 만료됐거나, 이미 사용됐습니다.');
const registrationFailed = () => new HttpError(400, 'registration_failed', '패스키 등록을 확인하지 못했습니다.');
const loginFailed = () => new HttpError(401, 'login_failed', '패스키를 확인하지 못했습니다.');

async function saveChallenge(db, config, kind, challenge, data) {
  const flowId = randomBytes(24).toString('base64url');
  await db.query('DELETE FROM challenges WHERE expires_at <= now()');
  await db.query(
    `INSERT INTO challenges (flow_id, kind, challenge, data, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
    [flowId, kind, challenge, JSON.stringify(data), config.challengeSeconds],
  );
  return flowId;
}

// 챌린지는 일회용: 검증을 시작할 때 삭제하며 꺼낸다. 성공하든 실패하든 다시 쓸 수 없다.
async function takeChallenge(db, flowId, kind) {
  if (!isId(flowId, 64)) throw badChallenge();
  const r = await db.query(
    'DELETE FROM challenges WHERE flow_id = $1 AND kind = $2 AND expires_at > now() RETURNING challenge, data',
    [flowId, kind],
  );
  if (!r.rows[0]) throw badChallenge();
  return { challenge: r.rows[0].challenge, data: JSON.parse(r.rows[0].data) };
}

function registrationOptions(config, username, webauthnUserId, existing) {
  return generateRegistrationOptions({
    rpName: config.rpName,
    rpID: config.rpID,
    userName: username,
    userDisplayName: username,
    userID: Buffer.from(webauthnUserId, 'base64url'),
    attestationType: 'none',
    excludeCredentials: existing.map((c) => ({ id: c.id, transports: JSON.parse(c.transports) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
}

async function verifyNewCredential(config, body, challenge) {
  try {
    const result = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
    });
    if (!result.verified) throw registrationFailed();
    return result.registrationInfo;
  } catch {
    throw registrationFailed();
  }
}

async function insertCredential(q, userId, name, info) {
  const { credential } = info;
  const transports = (Array.isArray(credential.transports) ? credential.transports : [])
    .filter((t) => typeof t === 'string' && t.length < 20)
    .slice(0, 8);
  await q(
    `INSERT INTO credentials (id, user_id, name, public_key, counter, transports, device_type, backed_up)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      credential.id,
      userId,
      name,
      Buffer.from(credential.publicKey).toString('base64url'),
      credential.counter,
      JSON.stringify(transports),
      info.credentialDeviceType,
      info.credentialBackedUp,
    ],
  );
}

// 새 계정: 초대 코드 확인 -> 챌린지 발급. 아직 계정은 만들지 않는다.
export async function registerOptions({ db, config, req, res }) {
  const body = await readJson(req);
  await rateLimit(db, 'register', clientIp(req, config));
  const code = normalizeCode(body.inviteCode);
  if (!code || !(await isLive(db, hashCode(code)))) throw badInvite();
  const username = String(body.username || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,20}$/.test(username)) {
    throw new HttpError(400, 'bad_username', '아이디는 영문 소문자, 숫자, -, _ 3~20자입니다.');
  }
  const passkeyName = cleanText(body.passkeyName, 40, '패스키 이름');
  const taken = await db.query('SELECT 1 FROM users WHERE username = $1', [username]);
  if (taken.rows.length) throw new HttpError(409, 'username_taken', '이미 사용 중인 아이디입니다.');

  const webauthnUserId = randomBytes(32).toString('base64url');
  const options = await registrationOptions(config, username, webauthnUserId, []);
  const flowId = await saveChallenge(db, config, 'register', options.challenge, {
    username,
    passkeyName,
    webauthnUserId,
    inviteHash: hashCode(code),
  });
  send(res, 200, { flowId, options });
}

export async function registerVerify({ db, config, req, res }) {
  const body = await readJson(req);
  await rateLimit(db, 'register', clientIp(req, config));
  const { challenge, data } = await takeChallenge(db, body.flowId, 'register');
  const info = await verifyNewCredential(config, body, challenge);
  const userId = randomUUID();
  let setCookie;
  try {
    // 코드 사용 처리, 계정, 패스키, 세션이 모두 성공하거나 모두 취소된다.
    await db.tx(async (q) => {
      if (!(await consumeInvite(q, data.inviteHash, data.username))) throw badInvite();
      await q('INSERT INTO users (id, username, webauthn_user_id) VALUES ($1, $2, $3)', [
        userId,
        data.username,
        data.webauthnUserId,
      ]);
      await insertCredential(q, userId, data.passkeyName, info);
      setCookie = await startSession(q, res, config, userId, info.credential.id);
    });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'already_registered', '이미 등록된 아이디 또는 패스키입니다.');
    throw e;
  }
  setCookie();
  send(res, 201, { ok: true, username: data.username });
}

// 로그인한 계정에 패스키 추가
export async function addPasskeyOptions({ db, config, req, res }) {
  const user = await requireUser(db, req, config);
  const body = await readJson(req);
  await rateLimit(db, 'register', clientIp(req, config));
  const passkeyName = cleanText(body.passkeyName, 40, '패스키 이름');
  const existing = await db.query('SELECT id, transports FROM credentials WHERE user_id = $1', [user.id]);
  if (existing.rows.length >= MAX_PASSKEYS) {
    throw new HttpError(409, 'too_many_passkeys', `패스키는 최대 ${MAX_PASSKEYS}개입니다.`);
  }
  const options = await registrationOptions(config, user.username, user.webauthn_user_id, existing.rows);
  const flowId = await saveChallenge(db, config, 'add', options.challenge, { userId: user.id, passkeyName });
  send(res, 200, { flowId, options });
}

export async function addPasskeyVerify({ db, config, req, res }) {
  const user = await requireUser(db, req, config);
  const body = await readJson(req);
  await rateLimit(db, 'register', clientIp(req, config));
  const { challenge, data } = await takeChallenge(db, body.flowId, 'add');
  if (data.userId !== user.id) throw badChallenge();
  const info = await verifyNewCredential(config, body, challenge);
  try {
    await db.tx(async (q) => {
      await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
      const n = await q('SELECT count(*)::int AS n FROM credentials WHERE user_id = $1', [user.id]);
      if (n.rows[0].n >= MAX_PASSKEYS) {
        throw new HttpError(409, 'too_many_passkeys', `패스키는 최대 ${MAX_PASSKEYS}개입니다.`);
      }
      await insertCredential(q, user.id, data.passkeyName, info);
    });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'already_registered', '이미 등록된 패스키입니다.');
    throw e;
  }
  send(res, 201, { ok: true });
}

// 등록을 중간에 취소하면 보관하던 챌린지도 지운다.
export async function registerCancel({ db, req, res }) {
  const body = await readJson(req);
  if (isId(body.flowId, 64)) {
    await db.query("DELETE FROM challenges WHERE flow_id = $1 AND kind IN ('register', 'add')", [body.flowId]);
  }
  send(res, 200, { ok: true });
}

export async function loginOptions({ db, config, req, res }) {
  await readJson(req);
  await rateLimit(db, 'login', clientIp(req, config));
  // allowCredentials 를 비워 아이디 입력 없이 로그인한다. 계정 존재 여부가 드러나지 않는다.
  const options = await generateAuthenticationOptions({ rpID: config.rpID, userVerification: 'required' });
  const flowId = await saveChallenge(db, config, 'login', options.challenge, {});
  send(res, 200, { flowId, options });
}

export async function loginVerify({ db, config, req, res }) {
  const body = await readJson(req);
  await rateLimit(db, 'login', clientIp(req, config));
  const { challenge } = await takeChallenge(db, body.flowId, 'login');
  const id = body.response?.id;
  if (!isId(id, 1400)) throw loginFailed();
  const found = await db.query(
    `SELECT c.id, c.user_id, c.public_key, c.counter, u.username, u.webauthn_user_id
     FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.id = $1`,
    [id],
  );
  const stored = found.rows[0];
  if (!stored) throw loginFailed(); // 삭제한 패스키는 여기서 거절된다.
  const handle = body.response?.response?.userHandle;
  if (handle && handle !== stored.webauthn_user_id) throw loginFailed();

  let result;
  try {
    // 저장해 둔 공개키로 서명을 확인한다.
    result = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
      credential: {
        id: stored.id,
        publicKey: new Uint8Array(Buffer.from(stored.public_key, 'base64url')),
        counter: Number(stored.counter),
      },
    });
  } catch {
    throw loginFailed();
  }
  if (!result.verified) throw loginFailed();

  let setCookie;
  await db.tx(async (q) => {
    const updated = await q(
      'UPDATE credentials SET counter = $2, last_used_at = now() WHERE id = $1 AND user_id = $3 RETURNING id',
      [stored.id, result.authenticationInfo.newCounter, stored.user_id],
    );
    if (!updated.rows.length) throw loginFailed();
    setCookie = await startSession(q, res, config, stored.user_id, stored.id);
  });
  setCookie();
  send(res, 200, { ok: true, username: stored.username });
}

export async function logout({ db, config, req, res }) {
  await endSession(db, req, res, config);
  send(res, 200, { ok: true });
}
