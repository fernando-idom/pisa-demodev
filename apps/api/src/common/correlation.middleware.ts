import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type CorrelatedRequest = Request & { correlationId?: string };

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: CorrelatedRequest, res: Response, next: NextFunction): void {
    const incoming = req.header('x-correlation-id')?.trim();
    const correlationId = incoming || randomUUID();
    req.correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);

    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      this.logger.log(
        `${req.method} ${req.originalUrl || req.url} ${res.statusCode} ${durationMs}ms [${correlationId}]`,
      );
    });

    next();
  }
}
