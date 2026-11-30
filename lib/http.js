export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

const MAX_BODY = 64 * 1024;

export async function readJson(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
    throw new HttpError(415, 'bad_content_type', 'JSON 요청만 받습니다.');
  }
  const bad = () => new HttpError(400, 'bad_request', '요청 형식이 올바르지 않습니다.');
  let body;
  try {
    // Vercel 은 req.body 를 미리 파싱해 준다. 내 PC 서버에서는 직접 읽는다.
    body = req.body;
    if (body === undefined) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) throw bad();
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    }
  } catch {
    throw bad();
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad();
  if (JSON.stringify(body).length > MAX_BODY) throw bad();
  return body;
}

export function getCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
