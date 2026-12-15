import { readFileSync } from 'node:fs';
import type { ConnectionOptions } from 'node:tls';

export function getSqlSslConfig(): boolean | ConnectionOptions {
  if (process.env['SQL_SSL'] !== 'true') {
    return false;
  }

  const sslMode = process.env['SQL_SSL_MODE'] || 'verify-full';
  if (sslMode === 'require') {
    return { rejectUnauthorized: false };
  }
  if (sslMode !== 'verify-full') {
    throw new Error('SQL_SSL_MODE must be either "require" or "verify-full".');
  }

  const caPath = process.env['SQL_SSL_CA_PATH'];
  if (!caPath) {
    return true;
  }

  return {
    ca: readFileSync(caPath, 'utf8'),
    rejectUnauthorized: true,
  };
}
