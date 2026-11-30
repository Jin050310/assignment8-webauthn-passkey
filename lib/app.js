// 모든 /api 요청의 입구. 라우팅, CSRF 확인, 오류 응답을 담당한다.
import { HttpError, send } from './http.js';
import * as auth from './routes/auth.js';
import * as priv from './routes/private.js';

const ROUTES = [
  ['POST', /^register\/options$/, auth.registerOptions],
  ['POST', /^register\/verify$/, auth.registerVerify],
  ['POST', /^register\/cancel$/, auth.registerCancel],
  ['POST', /^login\/options$/, auth.loginOptions],
  ['POST', /^login\/verify$/, auth.loginVerify],
  ['POST', /^logout$/, auth.logout],
  ['GET', /^me$/, priv.me],
  ['GET', /^passkeys$/, priv.listPasskeys],
  ['POST', /^passkeys\/options$/, auth.addPasskeyOptions],
  ['POST', /^passkeys\/verify$/, auth.addPasskeyVerify],
  ['DELETE', /^passkeys\/([A-Za-z0-9_-]{1,1400})$/, priv.deletePasskey],
  ['GET', /^private\/items$/, priv.listItems],
  ['POST', /^private\/items$/, priv.addItem],
  ['GET', /^private\/items\/([^/]{1,64})$/, priv.getItem],
  ['DELETE', /^private\/items\/([^/]{1,64})$/, priv.deleteItem],
  ['GET', /^private\/users\/([^/]{1,64})\/items$/, priv.listUserItems],
];

function routePath(req) {
  const url = new URL(req.url, 'http://internal');
  // Vercel rewrite 로 들어오면 원래 경로가 __path 에 담길 수 있다.
  const rewritten = url.searchParams.get('__path');
  const path = url.pathname.startsWith('/api/') && url.pathname !== '/api/index' ? url.pathname.slice(5) : rewritten;
  return (path || '').replace(/\/$/, '');
}

export function createApp({ db, config }) {
  return async function handle(req, res) {
    try {
      const path = routePath(req);
      const matches = ROUTES.filter(([, pattern]) => pattern.test(path));
      if (!matches.length) throw new HttpError(404, 'not_found', '없는 주소입니다.');
      const route = matches.find(([method]) => method === req.method);
      if (!route) throw new HttpError(405, 'method_not_allowed', '허용하지 않는 요청 방식입니다.');
      // CSRF: 상태를 바꾸는 요청은 우리 사이트에서 보낸 것만 받는다.
      if (req.method !== 'GET' && req.headers.origin !== config.origin) {
        throw new HttpError(403, 'bad_origin', '허용하지 않는 출처의 요청입니다.');
      }
      const [, pattern, handler] = route;
      await handler({ db, config, req, res, params: path.match(pattern).slice(1) });
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.code, message: e.message });
      // 요청 본문이나 비밀값이 로그에 남지 않도록 오류 종류만 적는다.
      console.error('server error', e.code || e.name);
      send(res, 500, { error: 'server_error', message: '서버 오류가 발생했습니다.' });
    }
  };
}
