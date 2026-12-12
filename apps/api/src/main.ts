import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

// Carga .env de la raiz del monorepo en desarrollo local sin sobreescribir vars de entorno existentes
function loadEnvFile(): void {
  const candidates = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')];
  const found = candidates.find((p) => existsSync(p));
  if (!found) return;
  for (const line of readFileSync(found, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const rawVal = trimmed.slice(eq + 1).trim();
    const value =
      (rawVal.startsWith("'") && rawVal.endsWith("'")) ||
      (rawVal.startsWith('"') && rawVal.endsWith('"'))
        ? rawVal.slice(1, -1)
        : rawVal;
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function bootstrap() {
  loadEnvFile();
  const app = await NestFactory.create(AppModule);
  if (process.env.TRUST_PROXY === 'true' || Boolean(process.env.K_SERVICE)) {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }
  app.use(helmet());

  const configuredOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (process.env.K_SERVICE && configuredOrigins.length === 0) {
    throw new Error('CORS_ORIGIN must be explicitly set when running on Cloud Run.');
  }
  app.enableCors({
    origin: configuredOrigins.length > 0 ? configuredOrigins : ['http://localhost:5173'],
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'X-Pdf-Sha256', 'X-Total-Documents', 'X-Correlation-Id'],
  });

  const enableSwagger = process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true';
  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Gestor de Impresión PiSA Texcoco — API')
      .setDescription('API V1 para consulta SAP (IMSS / IMSS-Bienestar), tablas de mantenimiento, emisión PDF y bitácora.')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.PORT || 3001);
  await app.listen(port);
  console.log(
    enableSwagger
      ? `PiSA Texcoco API escuchando en http://localhost:${port} (Swagger: http://localhost:${port}/api/docs)`
      : `PiSA Texcoco API escuchando en http://localhost:${port}`,
  );
}

bootstrap();
