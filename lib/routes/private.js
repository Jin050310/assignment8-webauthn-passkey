// 비공개 자료 조회와 패스키 관리. 모든 SQL 에 로그인한 사용자의 ID 조건이 들어간다.
import { randomUUID } from 'node:crypto';
import { HttpError, readJson, send } from '../http.js';
import { requireUser } from '../session.js';
import { cleanText } from '../validate.js';

const MAX_ITEMS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 남의 자료와 없는 자료를 같은 응답으로 거절한다.
const forbidden = () => new HttpError(403, 'forbidden', '이 자료에 접근할 권한이 없습니다.');

export async function me({ db, config, req, res }) {
  const user = await requireUser(db, req, config);
  send(res, 200, { userId: user.id, username: user.username, currentPasskeyId: user.credential_id });
}

async function ownItems(db, userId) {
  const r = await db.query(
    'SELECT id, title, body, created_at FROM items WHERE user_id = $1 ORDER BY created_at, id',
    [userId],
  );
  return r.rows;
}

// 주소의 ?user= 같은 값은 읽지 않는다. 항상 세션의 사용자 자료만 돌려준다.
export async function listItems({ db, config, req, res }) {
  const user = await requireUser(db, req, config);
  const items = await ownItems(db, user.id);
  send(res, 200, { owner: user.username, count: items.length, items });
}

export async function listUserItems({ db, config, req, res, params }) {
  const user = await requireUser(db, req, config);
  if (params[0] !== user.id) throw forbidden();
  const items = await ownItems(db, user.id);
  send(res, 200, { owner: user.username, count: items.length, items });
}

export async function getItem({ db, config, req, res, params }) {
  const user = await requireUser(db, req, config);
  if (!UUID.test(params[0])) throw forbidden();
  const r = await db.query('SELECT id, title, body, created_at FROM items WHERE id = $1 AND user_id = $2', [
    params[0],
    user.id,
  ]);
  if (!r.rows[0]) throw forbidden();
  send(res, 200, { item: r.rows[0] });
}

// 본문에 userId 를 적어 보내도 무시하고 세션의 사용자에게 저장한다.
export async function addItem({ db, config, req, res }) {
  const user = await requireUser(db, req, config);
  const body = await readJson(req);
  const title = cleanText(body.title, 60, '제목');
  const text = cleanText(body.body, 500, '내용');
  const id = randomUUID();
  await db.tx(async (q) => {
    await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const n = await q('SELECT count(*)::int AS n FROM items WHERE user_id = $1', [user.id]);
    if (n.rows[0].n >= MAX_ITEMS) throw new HttpError(409, 'too_many_items', `자료는 최대 ${MAX_ITEMS}개입니다.`);
    await q('INSERT INTO items (id, user_id, title, body) VALUES ($1, $2, $3, $4)', [id, user.id, title, text]);
  });
  send(res, 201, { id });
}

export async function deleteItem({ db, config, req, res, params }) {
  const user = await requireUser(db, req, config);
  if (!UUID.test(params[0])) throw forbidden();
  const r = await db.query('DELETE FROM items WHERE id = $1 AND user_id = $2 RETURNING id', [params[0], user.id]);
  if (!r.rows.length) throw forbidden();
  send(res, 200, { ok: true });
}

export async function listPasskeys({ db, config, req, res }) {
  const user = await requireUser(db, req, config);
  const r = await db.query(
    `SELECT id, name, public_key AS "publicKey", device_type AS "deviceType", backed_up AS "backedUp",
            transports, created_at AS "createdAt", last_used_at AS "lastUsedAt"
     FROM credentials WHERE user_id = $1 ORDER BY created_at, id`,
    [user.id],
  );
  send(res, 200, {
    passkeys: r.rows.map((p) => ({
      ...p,
      transports: JSON.parse(p.transports),
      current: p.id === user.credential_id,
    })),
  });
}

export async function deletePasskey({ db, config, req, res, params }) {
  const user = await requireUser(db, req, config);
  const signedOut = await db.tx(async (q) => {
    // 사용자 행을 잠가, 동시에 두 개를 지워 0개가 되는 일을 막는다.
    await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const mine = await q('SELECT id FROM credentials WHERE user_id = $1', [user.id]);
    if (!mine.rows.some((c) => c.id === params[0])) throw forbidden();
    if (mine.rows.length === 1) {
      throw new HttpError(
        409,
        'last_passkey',
        '마지막 패스키는 삭제할 수 없습니다. 다른 패스키를 먼저 등록해 주세요.',
      );
    }
    await q('DELETE FROM credentials WHERE id = $1 AND user_id = $2', [params[0], user.id]);
    return params[0] === user.credential_id;
  });
  send(res, 200, { ok: true, signedOut });
}
