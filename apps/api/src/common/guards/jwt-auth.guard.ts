import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { Inject } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { getRequestContext } from '../context/request-context';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

interface AccessTokenPayload {
  sub: string;
  tenantId: string;
  sessionId: string;
  role: string;
  permissions: string[];
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest();
    if (isPublic) {
      request.user = undefined;
      return true;
    }

    const header: string | undefined = request.headers['authorization'];
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Token de acesso ausente.' });
    }
    const token = header.slice('Bearer '.length).trim();

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException({ code: 'TOKEN_INVALID', message: 'Token de acesso inválido ou expirado.' });
    }

    const session = await this.db.session.findFirst({
      where: { id: payload.sessionId, revokedAt: null },
      select: { id: true },
    });
    if (!session) {
      throw new UnauthorizedException({ code: 'SESSION_REVOKED', message: 'Sessão encerrada. Faça login novamente.' });
    }

    request.user = payload;

    const ctx = getRequestContext();
    if (ctx) {
      ctx.userId = payload.sub;
      ctx.tenantId = payload.tenantId;
      ctx.sessionId = payload.sessionId;
    }

    return true;
  }
}
