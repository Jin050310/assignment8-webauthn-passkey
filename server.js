// 내 PC 개발 서버. `npm run dev -- --invite` 로 실행하면 초대 링크를 콘솔에 한 번 보여준다.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createApp } from './lib/app.js';
import { loadConfig } from './lib/config.js';
import { openLocal } from './lib/db.js';
import { createInvite } from './lib/invite.js';

const port = Number(process.env.PORT || 3000);
const config = loadConfig({ PORT: String(port) });
// --memory 를 붙이면 끄는 즉시 사라지는 DB 를 쓴다.
const db = await openLocal(process.argv.includes('--memory') ? undefined : './.data');
const app = createApp({ db, config });
const headers = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url))).headers[0].headers;

// 정해 둔 파일만 내보낸다.
const FILES = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/private.css': ['private.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
};

createServer(async (req, res) => {
  // 로컬은 HTTP 이므로 HSTS 는 빼고, 나머지 보안 헤더는 운영과 같게 붙인다.
  for (const h of headers) if (h.key !== 'Strict-Transport-Security') res.setHeader(h.key, h.value);
  const path = req.url.split('?')[0];
  if (path.startsWith('/api/')) return app(req, res);
  const file = Object.hasOwn(FILES, path) ? FILES[path] : null;
  if (!file) {
    res.statusCode = 404;
    return res.end('not found');
  }
  res.setHeader('Content-Type', `${file[1]}; charset=utf-8`);
  res.end(await readFile(new URL(`./public/${file[0]}`, import.meta.url)));
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));

if (process.argv.includes('--invite')) {
  try {
    const invite = await createInvite(db, { issuedBy: 'local-console' });
    console.log(`초대 링크(한 번만 표시): ${config.origin}/#invite=${invite.code}`);
  } catch (e) {
    console.log(`초대 링크를 만들지 못했습니다: ${e.message}`);
  }
}
