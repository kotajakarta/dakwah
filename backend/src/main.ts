import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import * as express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

function toOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl?.trim()) {
    return null;
  }
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return null;
  }
}

function resolveFrontendDistDir(configuredDir?: string): string | null {
  const candidates = [
    configuredDir?.trim(),
    resolve(process.cwd(), 'public'),
    resolve(process.cwd(), '..', 'frontend', 'dist'),
  ].filter((dir): dir is string => Boolean(dir));

  for (const dir of candidates) {
    if (existsSync(join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.enableShutdownHooks();

  const ssoOrigin = toOrigin(config.get<string>('SSO_ISSUER'));
  const s3Origin = toOrigin(config.get<string>('S3_ENDPOINT'));
  const connectSrc = ["'self'", ...(ssoOrigin ? [ssoOrigin] : [])];
  const imgSrc = [
    "'self'",
    'data:',
    'blob:',
    'https:',
    ...(s3Origin ? [s3Origin] : []),
  ];

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc,
          connectSrc,
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );

  const corsOrigin =
    config.get<string>('CORS_ORIGIN')?.trim() || 'http://localhost:5173';
  const origins = corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origins,
    credentials: true,
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const expressApp = app.getHttpAdapter().getInstance() as express.Express;

  expressApp.get(
    '/api/health',
    (_req: express.Request, res: express.Response) => {
      res.status(200).json({ status: 'ok' });
    },
  );

  const frontendDistDir = resolveFrontendDistDir(
    config.get<string>('FRONTEND_DIST_DIR'),
  );
  if (frontendDistDir) {
    expressApp.use(express.static(frontendDistDir, { index: false }));
    expressApp.get(
      /^(?!\/api(?:\/|$)).*/,
      (_req: express.Request, res: express.Response) => {
        res.sendFile(join(frontendDistDir, 'index.html'));
      },
    );
    Logger.log(
      `Menyajikan frontend statis dari ${frontendDistDir}`,
      'Bootstrap',
    );
  }

  const port = Number(config.get<string>('PORT') || 3001);
  const host = config.get<string>('HOST')?.trim() || '127.0.0.1';
  await app.listen(port, host);
  Logger.log(`Backend Dakwah berjalan di http://${host}:${port}`, 'Bootstrap');
}

void bootstrap();
