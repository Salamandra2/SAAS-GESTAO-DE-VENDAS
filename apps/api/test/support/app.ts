import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ensureTestDatabase } from './db';

export async function createTestApp(): Promise<INestApplication> {
  await ensureTestDatabase();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: ['error'] });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  await app.init();
  return app;
}

export function http(app: INestApplication): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

function extractSetCookie(res: any): string | undefined {
  const raw = res.headers['set-cookie'];
  if (!raw) return undefined;
  const first = Array.isArray(raw) ? raw[0] : raw;
  return String(first).split(';')[0];
}

export interface LoginResult {
  accessToken: string;
  refreshTokenCookie?: string;
  body: any;
}

export async function login(
  app: INestApplication,
  email: string,
  password = 'Password123!',
): Promise<LoginResult> {
  const res = await http(app).post('/api/auth/login').send({ email, password }).expect(200);
  return {
    accessToken: res.body.data.accessToken,
    refreshTokenCookie: extractSetCookie(res),
    body: res.body.data,
  };
}
