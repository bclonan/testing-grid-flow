import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool } from '../packages/core/src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schema = await fs.readFile(path.join(__dirname, '../infra/db/001_schema.sql'), 'utf8');
const seed = await fs.readFile(path.join(__dirname, '../infra/db/002_seed.sql'), 'utf8');
const pool = getPool();
await pool.query(schema);
await pool.query(seed);
console.log('Database seeded');
await pool.end();
