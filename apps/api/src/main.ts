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
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function bootstrap() {
  loadEnvFile();
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()) || ['http://localhost:5173'],
    exposedHeaders: ['Content-Disposition', 'X-Pdf-Sha256', 'X-Total-Documents', 'X-Correlation-Id'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Gestor de Impresión PiSA Texcoco — API')
    .setDescription('API V1 para consulta SAP (IMSS / IMSS-Bienestar), tablas de mantenimiento, emisión PDF y bitácora.')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT || 3001);
  await app.listen(port);
  console.log(`PiSA Texcoco API escuchando en http://localhost:${port} (Swagger: http://localhost:${port}/api/docs)`);
}

bootstrap();
