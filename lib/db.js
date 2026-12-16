import 'server-only';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

// With DATABASE_URL set (Supabase, Neon, RDS…), use a real Postgres pool.
// Without it, use an embedded Postgres stored in ./.data so local development needs no install.
// Both expose query(sql, params) -> { rows }, and the SQL is identical.

async function connect() {
  let db;
  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const url = process.env.DATABASE_URL;
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    db = new Pool({ connectionString: url, max: 10, ssl: local ? false : { rejectUnauthorized: false } });
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = process.env.PGLITE_DIR || path.join(process.cwd(), '.data', 'pglite');
    await mkdir(dir, { recursive: true });
    db = new PGlite(dir);
  }
  const schema = await readFile(path.join(process.cwd(), 'lib', 'schema.sql'), 'utf8');
  if (db.exec) await db.exec(schema);
  else await db.query(schema);
  return db;
}

// Keep one connection across hot reloads in development.
const g = globalThis;
function getDb() {
  g.__tagDb ??= connect().catch(error => { g.__tagDb = undefined; throw error; });
  return g.__tagDb;
}

export async function query(sql, params = []) {
  const db = await getDb();
  return db.query(sql, params);
}

// Runs fn(q) inside one transaction; q has the same signature as query().
export async function transaction(fn) {
  const db = await getDb();
  if (db.transaction) return db.transaction(tx => fn((sql, params = []) => tx.query(sql, params)));
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn((sql, params = []) => client.query(sql, params));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
