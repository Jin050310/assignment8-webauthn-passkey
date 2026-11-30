// ORIGIN 과 RP_ID 는 서버 설정에서만 정한다. 요청의 Host 헤더는 믿지 않는다.
export function loadConfig(env = process.env) {
  const onVercel = Boolean(env.VERCEL);
  if (onVercel && (!env.ORIGIN || !env.DATABASE_URL)) {
    throw new Error('ORIGIN 과 DATABASE_URL 환경변수가 필요합니다');
  }
  const origin = env.ORIGIN || `http://localhost:${env.PORT || 3000}`;
  const url = new URL(origin);
  if (url.origin !== origin) throw new Error('ORIGIN 은 경로 없이 https://도메인 형식이어야 합니다');
  const secure = url.protocol === 'https:';
  if (!secure && url.hostname !== 'localhost') throw new Error('localhost 가 아니면 HTTPS 만 허용합니다');
  return {
    origin,
    rpID: url.hostname,
    rpName: '조정진 포트폴리오',
    secure,
    onVercel,
    sessionSeconds: 60 * 60,
    challengeSeconds: 5 * 60,
  };
}
