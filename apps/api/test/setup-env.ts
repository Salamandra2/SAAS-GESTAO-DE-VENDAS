import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

for (const candidate of [resolve(process.cwd(), '../../.env'), resolve(process.cwd(), '.env')]) {
  if (existsSync(candidate)) {
    config({ path: candidate });
    break;
  }
}

process.env.NODE_ENV = 'test';

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL?.replace(/(postgresql:\/\/[^/]+\/)[^?]+/, '$1saas_vendas_test');

process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-0123456789abcdef';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-0123456789abcf';
process.env.RATE_LIMIT_LOGIN_MAX ||= '100';
