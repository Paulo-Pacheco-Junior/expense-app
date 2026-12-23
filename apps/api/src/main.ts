import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { createApp } from './app.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  const app = await createApp();
  app.enableShutdownHooks();
  const configService = app.get(ConfigService<Env, true>);
  const port = configService.get('PORT', { infer: true });

  await app.listen(port, '0.0.0.0');
  console.log(`expenseapp API (NestJS) running on http://localhost:${port}`);
}

void bootstrap();
