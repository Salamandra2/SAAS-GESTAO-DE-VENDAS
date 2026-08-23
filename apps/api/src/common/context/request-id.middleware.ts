import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { newRequestContext, runWithRequestContext } from './request-context';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const ctx = newRequestContext(req.ip, req.headers['user-agent']);
    res.setHeader('X-Request-Id', ctx.requestId);
    runWithRequestContext(ctx, next);
  }
}
