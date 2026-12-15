import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { getSqlSslConfig } from './ssl.ts';

dotenv.config();

const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const sqlPort = Number(process.env['SQL_PORT'] || '5432');
const user = process.env['SQL_ADMIN_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'];
if (!sqlHost) throw new Error('SQL_HOST must be set in environment variables.');
if (!sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
if (!Number.isInteger(sqlPort) || sqlPort < 1 || sqlPort > 65535) {
  throw new Error('SQL_PORT must be an integer between 1 and 65535.');
}
if (!user) throw new Error('SQL_ADMIN_USER must be set in environment variables.');
if (!password) throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    port: sqlPort,
    user,
    password,
    database: sqlDbName,
    ssl: getSqlSslConfig(),
  },
  verbose: true,
});
