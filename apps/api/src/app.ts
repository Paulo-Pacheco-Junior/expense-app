import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { setupSwagger } from './config/swagger.js';

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    process.env.NODE_ENV === 'test' ? { logger: ['error', 'warn'] } : undefined,
  );

  const helmetMiddleware = helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      req.path === '/docs' ||
      req.path.startsWith('/docs/') ||
      req.path === '/docs-json'
    ) {
      next();
      return;
    }

    helmetMiddleware(req, res, next);
  });
  app.enableCors();

  app.setGlobalPrefix('api/v1');

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  app.useStaticAssets(uploadsDir, { prefix: '/uploads/' });

  app.useGlobalFilters(new AllExceptionsFilter());
  setupSwagger(app);

  return app;
}
