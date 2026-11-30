// 운영: Postgres(DATABASE_URL). 내 PC·테스트: PGlite(내장 Postgres).
// 둘 다 query(sql, params) -> { rows } 와 tx(fn) 를 제공한다.
import { SCHEMA } from './schema.js';

export async function openPostgres(connectionString) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString, max: 3 });
  pool.on('error', (e) => console.error('db pool error', e.code || e.name));
  return {
    query: (sql, params) => pool.query(sql, params),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn((sql, params) => client.query(sql, params));
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function openLocal(dataDir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite(dataDir); // dataDir 가 없으면 메모리 DB
  await lite.waitReady;
  const db = {
    query: (sql, params) => lite.query(sql, params),
    tx: (fn) => lite.transaction((t) => fn((sql, params) => t.query(sql, params))),
    close: () => lite.close(),
  };
  await migrate(db);
  return db;
}

export async function migrate(db) {
  for (const sql of SCHEMA) await db.query(sql);
}
