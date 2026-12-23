import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { buildCorsConfig } from './config/cors.js';
import { isSwaggerEnabled, setupSwagger } from './config/swagger.js';

function isDocsPath(requestPath: string): boolean {
  return (
    requestPath === '/docs' ||
    requestPath.startsWith('/docs/') ||
    requestPath === '/docs-json'
  );
}

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    process.env.NODE_ENV === 'test' ? { logger: ['error', 'warn'] } : undefined,
  );

  const apiHelmet = helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  const docsHelmet = helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
      },
    },
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isDocsPath(req.path)) {
      docsHelmet(req, res, next);
      return;
    }

    apiHelmet(req, res, next);
  });
  app.enableCors(
    buildCorsConfig({
      nodeEnv: process.env.NODE_ENV,
      corsOrigins: process.env.CORS_ORIGINS,
    }),
  );

  app.setGlobalPrefix('api/v1');

  app.useGlobalFilters(new AllExceptionsFilter());

  if (isSwaggerEnabled()) {
    setupSwagger(app);
  }

  return app;
}
