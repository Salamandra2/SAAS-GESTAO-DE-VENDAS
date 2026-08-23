import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class WrapResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((body) => {
        if (body === undefined || body === null) return { data: null };
        if (typeof body === 'object' && !Array.isArray(body) && 'data' in (body as Record<string, unknown>) && 'meta' in (body as Record<string, unknown>)) {
          return body;
        }
        return { data: body };
      }),
    );
  }
}
