// 새 DB 에 테이블을 만든다. 이미 있는 테이블과 데이터는 바꾸지 않는다.
import { migrate, openPostgres } from '../lib/db.js';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL 환경변수를 설정한 뒤 실행하세요.');
  process.exit(1);
}
const db = await openPostgres(process.env.DATABASE_URL);
try {
  await migrate(db);
  console.log('테이블 준비 완료');
} finally {
  await db.close();
}
