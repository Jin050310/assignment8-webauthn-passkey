import { HttpError } from './http.js';

const WINDOW_SECONDS = 10 * 60;
export const LIMITS = {
  register: { ip: 20, global: 100 },
  login: { ip: 30, global: 300 },
};

// 확인하기 전에 센다. 한 문장의 upsert 라 여러 서버가 동시에 세어도 정확하다.
async function hit(db, bucket) {
  const r = await db.query(
    `INSERT INTO rate_limits AS r (bucket, hits, reset_at)
     VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (bucket) DO UPDATE SET
       hits = CASE WHEN r.reset_at <= now() THEN 1 ELSE r.hits + 1 END,
       reset_at = CASE WHEN r.reset_at <= now() THEN excluded.reset_at ELSE r.reset_at END
     RETURNING hits`,
    [bucket, WINDOW_SECONDS],
  );
  return r.rows[0].hits;
}

export function clientIp(req, config) {
  // Vercel 위에서만 플랫폼이 넣는 헤더를 읽는다. 그 밖에는 연결 주소만 쓴다.
  if (config.onVercel) {
    const value = req.headers['x-vercel-forwarded-for'];
    if (value) return String(value).split(',')[0].trim().slice(0, 64);
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function rateLimit(db, kind, ip) {
  const limit = LIMITS[kind];
  const tooMany = () => new HttpError(429, 'too_many_requests', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  await db.query('DELETE FROM rate_limits WHERE reset_at <= now()');
  // 전체 상한을 먼저 본다. 넘으면 IP 기록을 더 만들지 않으므로 기록 크기도 제한된다.
  if ((await hit(db, `${kind}:all`)) > limit.global) throw tooMany();
  if ((await hit(db, `${kind}:ip:${ip}`)) > limit.ip) throw tooMany();
}
