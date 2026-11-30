// 초대 코드 관리 (서버를 직접 다루는 사람용). DATABASE_URL 이 설정된 터미널에서 실행한다.
//   npm run invite -- create [일수]
//   npm run invite -- list
//   npm run invite -- revoke <번호>
import { userInfo } from 'node:os';
import { openPostgres } from '../lib/db.js';
import { createInvite, listInvites, revokeInvite } from '../lib/invite.js';

const { DATABASE_URL, ORIGIN } = process.env;
if (!DATABASE_URL || !ORIGIN) {
  console.error('DATABASE_URL 과 ORIGIN 환경변수를 설정한 뒤 실행하세요. (내 PC 개발은 npm run dev -- --invite)');
  process.exit(1);
}
const [command, arg] = process.argv.slice(2);
const db = await openPostgres(DATABASE_URL);
try {
  if (command === 'create') {
    const invite = await createInvite(db, { issuedBy: userInfo().username, days: arg ? Number(arg) : undefined });
    console.log(`#${invite.id} 만료: ${new Date(invite.expiresAt).toISOString()}`);
    console.log(`초대 링크(다시 볼 수 없음): ${ORIGIN}/#invite=${invite.code}`);
  } else if (command === 'list') {
    console.table(await listInvites(db));
  } else if (command === 'revoke') {
    console.log((await revokeInvite(db, Number(arg))) ? '취소했습니다.' : '취소할 수 있는 코드가 아닙니다.');
  } else {
    console.log('사용법: create [일수] | list | revoke <번호>');
  }
} finally {
  await db.close();
}
