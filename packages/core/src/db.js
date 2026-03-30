import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

let pool;
let poolErrorHandlerRegistered = false;

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/runtime_grid';
    pool = new Pool({ connectionString });
    if (!poolErrorHandlerRegistered) {
      pool.on('error', (error) => {
        console.error('database pool error', error.code || error.message);
      });
      poolErrorHandlerRegistered = true;
    }
  }
  return pool;
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
