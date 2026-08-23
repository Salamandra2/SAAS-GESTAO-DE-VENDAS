import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

let ready: Promise<void> | null = null;

export function ensureTestDatabase(): Promise<void> {
  ready ??= setup();
  return ready;
}

async function setup(): Promise<void> {
  const docker = (sql: string) =>
    execSync(`docker exec saas-postgres psql -U saas -d postgres -c "${sql}"`, { stdio: 'pipe' });

  // WITH (FORCE) encerra conexões remanescentes (PostgreSQL 13+) antes do drop.
  docker('DROP DATABASE IF EXISTS saas_vendas_test WITH (FORCE);');
  docker('CREATE DATABASE saas_vendas_test;');

  const url = process.env.DATABASE_URL;
  console.log('[test-db] host/db:', url ? url.replace(/\/\/.*@/, '//***@') : '(undefined)');

  execSync('pnpm exec prisma migrate deploy', {
    cwd: resolve(__dirname, '../..'),
    env: process.env,
    stdio: 'pipe',
  });
}
