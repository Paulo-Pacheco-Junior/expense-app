import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET deve ter no mínimo 32 caracteres'),
  STORAGE_PROVIDER: z.enum(['local', 'r2', 's3']).default('local'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:3333'),
  SWAGGER_ENABLED: z.enum(['true', 'false']).optional(),
  CORS_ORIGINS: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);

  if (!parsed.success) {
    console.error(
      'Variáveis de ambiente inválidas:',
      parsed.error.flatten().fieldErrors,
    );
    throw new Error('Falha na validação das variáveis de ambiente');
  }

  return parsed.data;
}
