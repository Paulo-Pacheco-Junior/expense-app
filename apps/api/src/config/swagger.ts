import { Logger, type INestApplication } from '@nestjs/common';
import { ApiBody, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { toJSONSchema, type ZodType } from 'zod';

const logger = new Logger('Swagger');

export function isSwaggerEnabled(): boolean {
  const flag = process.env.SWAGGER_ENABLED;
  if (flag === 'true') {
    return true;
  }
  if (flag === 'false') {
    return false;
  }
  return process.env.NODE_ENV !== 'production';
}

export function zodToOpenApiSchema(
  input: ZodType,
): Record<string, unknown> | undefined {
  try {
    const jsonSchema = toJSONSchema(input, {
      io: 'input',
      target: 'openapi-3.0',
      unrepresentable: 'any',
    });

    if (
      typeof jsonSchema !== 'object' ||
      jsonSchema === null ||
      Array.isArray(jsonSchema)
    ) {
      return undefined;
    }

    const { $schema: _schema, ...schema } = jsonSchema as Record<
      string,
      unknown
    > & { $schema?: unknown };

    return schema;
  } catch (error) {
    logger.error(
      'Falha ao converter schema Zod para OpenAPI',
      error instanceof Error ? error.stack : String(error),
    );
    return undefined;
  }
}

export function ApiZodBody(input: ZodType): MethodDecorator {
  const schema = zodToOpenApiSchema(input);
  if (!schema) {
    return () => undefined;
  }

  return ApiBody({ schema } as Parameters<typeof ApiBody>[0]);
}

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('expenseapp')
    .setDescription('API de despesas e reembolsos corporativos')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);
}
