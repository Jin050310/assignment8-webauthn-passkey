// 로그인 상태는 서버 세션. 쿠키에는 무작위 토큰, DB 에는 그 해시만 저장한다.
import { createHash, randomBytes } from 'node:crypto';
import { HttpError, getCookie } from './http.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
export const cookieName = (config) => (config.secure ? '__Host-session' : 'session');

function cookie(config, value, maxAge) {
  const secure = config.secure ? '; Secure' : '';
  return `${cookieName(config)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function startSession(q, res, config, userId, credentialId) {
  const token = randomBytes(32).toString('base64url');
  await q('DELETE FROM sessions WHERE expires_at <= now()');
  await q(
    `INSERT INTO sessions (token_hash, user_id, credential_id, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [hashToken(token), userId, credentialId, config.sessionSeconds],
  );
  return () => res.setHeader('Set-Cookie', cookie(config, token, config.sessionSeconds));
}

export async function endSession(db, req, res, config) {
  const token = getCookie(req, cookieName(config));
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  res.setHeader('Set-Cookie', cookie(config, '', 0));
}

// 비공개 API 가 모두 거치는 공통 확인 함수.
export async function requireUser(db, req, config) {
  const token = getCookie(req, cookieName(config));
  if (token) {
    const r = await db.query(
      `SELECT u.id, u.username, u.webauthn_user_id, s.credential_id
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)],
    );
    if (r.rows[0]) return r.rows[0];
  }
  throw new HttpError(401, 'unauthorized', '패스키로 로그인해야 합니다.');
}
