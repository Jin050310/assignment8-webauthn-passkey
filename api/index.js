// Vercel 서버리스 함수. vercel.json 이 /api/* 를 여기로 보낸다.
import { createApp } from '../lib/app.js';
import { loadConfig } from '../lib/config.js';
import { openPostgres } from '../lib/db.js';

let appPromise;

async function init() {
  const config = loadConfig();
  const db = await openPostgres(process.env.DATABASE_URL);
  return createApp({ db, config });
}

export default async function handler(req, res) {
  try {
    appPromise ??= init();
    const app = await appPromise;
    return await app(req, res);
  } catch (e) {
    appPromise = undefined;
    console.error('init error', e.code || e.name);
    res.statusCode = 500;
    res.end('server error');
  }
}
