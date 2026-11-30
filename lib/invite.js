// 초대 코드: 발급·조회·취소는 서버를 직접 다루는 사람(명령줄)만 한다. 웹 API 는 없다.
import { createHash, randomBytes } from 'node:crypto';

// 헷갈리는 0, O, 1, I 를 뺀 32글자. 한 글자가 5비트, 12글자 = 60비트.
export const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 12;
export const MAX_LIVE = 5;
export const DEFAULT_DAYS = 7;

export function generateCode() {
  // 256 은 32 의 배수라 나머지 연산에 치우침이 없다.
  return Array.from(randomBytes(LENGTH), (b) => ALPHABET[b % 32]).join('');
}

export function normalizeCode(input) {
  if (typeof input !== 'string' || input.length > 40) return null;
  const code = input.toUpperCase().replace(/[-\s]/g, '');
  return code.length === LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

export const hashCode = (code) => createHash('sha256').update(code).digest('hex');

const LIVE = 'used_at IS NULL AND revoked_at IS NULL AND expires_at > now()';

export async function createInvite(db, { issuedBy, days = DEFAULT_DAYS }) {
  if (!Number.isFinite(days) || days <= 0 || days > 30) throw new Error('만료 기간은 1~30일이어야 합니다');
  const code = generateCode();
  const row = await db.tx(async (q) => {
    await q('LOCK TABLE invites IN SHARE ROW EXCLUSIVE MODE');
    const live = await q(`SELECT count(*)::int AS n FROM invites WHERE ${LIVE}`);
    if (live.rows[0].n >= MAX_LIVE) throw new Error(`살아 있는 코드는 최대 ${MAX_LIVE}개입니다. 먼저 취소하세요`);
    const r = await q(
      `INSERT INTO invites (code_hash, issued_by, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3)) RETURNING id, expires_at`,
      [hashCode(code), issuedBy, days * 86400],
    );
    return r.rows[0];
  });
  // 원문은 여기서 한 번만 돌려준다. DB 에는 해시만 남는다.
  return { id: row.id, expiresAt: row.expires_at, code: code.match(/.{4}/g).join('-') };
}

export async function listInvites(db) {
  const r = await db.query(
    `SELECT id, issued_by, issued_at, expires_at, used_by, used_at, revoked_at,
       CASE WHEN used_at IS NOT NULL THEN '사용됨' WHEN revoked_at IS NOT NULL THEN '취소됨'
            WHEN expires_at <= now() THEN '만료' ELSE '사용 가능' END AS status
     FROM invites ORDER BY id`,
  );
  return r.rows;
}

export async function revokeInvite(db, id) {
  const r = await db.query(`UPDATE invites SET revoked_at = now() WHERE id = $1 AND ${LIVE} RETURNING id`, [id]);
  return r.rows.length === 1;
}

export async function isLive(db, codeHash) {
  const r = await db.query(`SELECT 1 FROM invites WHERE code_hash = $1 AND ${LIVE}`, [codeHash]);
  return r.rows.length === 1;
}

// 가입 트랜잭션 안에서 호출한다. 조건부 갱신이라 동시에 요청해도 한 명만 성공한다.
export async function consumeInvite(q, codeHash, username) {
  const r = await q(
    `UPDATE invites SET used_at = now(), used_by = $2 WHERE code_hash = $1 AND ${LIVE} RETURNING id`,
    [codeHash, username],
  );
  return r.rows.length === 1;
}
