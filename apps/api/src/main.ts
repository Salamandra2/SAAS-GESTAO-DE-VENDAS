import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getEnv } from './config/env';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.use(cookieParser());
  app.enableCors({
    origin: [env.APP_URL, 'http://localhost:3000', 'http://localhost:5173'],
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  await app.listen(env.PORT);
  console.log(`[api] HTTP rodando em http://localhost:${env.PORT}/api (${env.NODE_ENV})`);
}

void bootstrap();
