import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { getRequestContext } from '../context/request-context';

const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'BUSINESS_RULE',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const ctx = getRequestContext();

    const { status, code, message, details } = this.resolve(exception);

    if (status >= 500) {
      this.logger.error(
        `requestId=${ctx?.requestId ?? '-'} ${message}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res.status(status).json({
      success: false,
      error: { code, message, ...(details !== undefined ? { details } : {}) },
      requestId: ctx?.requestId ?? null,
    });
  }

  private resolve(exception: unknown): { status: number; code: string; message: string; details?: unknown } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'object' && response !== null && 'code' in (response as Record<string, unknown>)) {
        const r = response as Record<string, unknown>;
        return {
          status,
          code: String(r.code),
          message: typeof r.message === 'string' ? r.message : exception.message,
          details: r.details,
        };
      }
      const message =
        typeof response === 'string'
          ? response
          : Array.isArray((response as Record<string, unknown>)?.message)
            ? ((response as Record<string, unknown>).message as string[]).join(', ')
            : exception.message;
      return { status, code: STATUS_CODE_MAP[status] ?? 'HTTP_ERROR', message };
    }

    if (exception instanceof ZodError) {
      return { status: HttpStatus.BAD_REQUEST, code: 'VALIDATION_ERROR', message: 'Dados inválidos.' };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return { status: HttpStatus.CONFLICT, code: 'CONFLICT', message: 'Registro duplicado.' };
      }
      if (exception.code === 'P2025') {
        return { status: HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Registro não encontrado.' };
      }
    }

    if (
      exception instanceof Error &&
      (exception.message === 'PRISMA_TENANT_UPSERT_FORBIDDEN' ||
        exception.message === 'PRISMA_TENANT_RAW_FORBIDDEN')
    ) {
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        code: 'INTERNAL_ERROR',
        message: 'Operação não permitida no contexto multi-tenant.',
      };
    }

    return { status: HttpStatus.INTERNAL_SERVER_ERROR, code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' };
  }
}
