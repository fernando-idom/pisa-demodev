import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type CorrelatedRequest = Request & { correlationId?: string };

const SAFE_CORRELATION_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: CorrelatedRequest, res: Response, next: NextFunction): void {
    const incoming = req.header('x-correlation-id')?.trim();
    const correlationId =
      incoming && SAFE_CORRELATION_ID_RE.test(incoming) ? incoming : randomUUID();
    req.correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);

    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      const safeUrl = String(req.originalUrl || req.url).replace(/[\r\n]/g, '');
      this.logger.log(
        `${req.method} ${safeUrl} ${res.statusCode} ${durationMs}ms [${correlationId}]`,
      );
    });

    next();
  }
}
