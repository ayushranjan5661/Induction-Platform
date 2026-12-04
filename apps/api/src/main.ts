import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';
import type { Env } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // The web apps reach the API through a proxy on this machine (Vite in development). Trust its
  // X-Forwarded-For so req.ip is the real client; otherwise every visitor shares the proxy's
  // address and the per-address sign-in limit would lock everyone out at once.
  const trust = config.get('TRUST_PROXY', { infer: true });
  app.set(
    'trust proxy',
    /^\d+$/.test(trust)
      ? Number(trust)
      : trust === 'true'
        ? true
        : trust === 'false'
          ? false
          : trust,
  );

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new PrismaExceptionFilter(app.getHttpAdapter()));
  app.use(cookieParser());
  // Two web apps call this API: staff and candidates.
  app.enableCors({
    origin: [
      config.get('APP_URL', { infer: true }),
      config.get('CANDIDATE_APP_URL', { infer: true }),
    ],
    credentials: true,
  });
  app.enableShutdownHooks();

  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);
  new Logger('Bootstrap').log(`API ready on http://localhost:${port}/api/v1`);
}

void bootstrap();
