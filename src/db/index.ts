import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { getSqlSslConfig } from './ssl.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const port = Number(process.env['SQL_PORT'] || '5432');
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SQL_PORT must be an integer between 1 and 65535.');
    }

    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      port,
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      ssl: getSqlSslConfig(),
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
