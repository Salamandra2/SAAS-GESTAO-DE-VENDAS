import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { verify } from 'argon2';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { getEnv } from '../../config/env';
import { getRequestContext } from '../../common/context/request-context';
import { AuditService } from '../audit/audit.service';
import { RateLimitService } from './rate-limit.service';
import type { LoginDto } from './auth.schemas';

const REFRESH_COOKIE = 'refresh_token';

export interface AuthMeta {
  ip?: string;
  userAgent?: string;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function randomToken(): string {
  return randomBytes(48).toString('base64url');
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async login(dto: LoginDto, meta: AuthMeta): Promise<{ accessToken: string; refreshToken: string; user: unknown }> {
    const env = getEnv();
    this.rateLimit.consume(`login:${meta.ip ?? 'unknown'}`, env.RATE_LIMIT_LOGIN_MAX, 60_000);

    const user = await this.db.user.findFirst({
      where: { email: dto.email },
      include: { role: true },
    });

    const valid =
      user && !user.deletedAt && user.active && (await verify(user.passwordHash, dto.password));
    if (!valid || !user) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha incorretos.' });
    }

    const session = await this.createSession(user.id, meta);
    const accessToken = await this.signAccessToken(user.id, user.tenantId, session.id, user.role);

    await this.audit.write(
      { action: 'LOGIN_SUCCESS', entityType: 'user', entityId: user.id },
      { tenantId: user.tenantId, userId: user.id },
    );

    return {
      accessToken,
      refreshToken: session.refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: { id: user.role.id, name: user.role.name, permissions: user.role.permissions },
        tenantId: user.tenantId,
      },
    };
  }

  async refresh(
    refreshToken: string | undefined,
    meta: AuthMeta,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    if (!refreshToken) {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH', message: 'Refresh token ausente.' });
    }

    const hash = sha256(refreshToken);
    const session = await this.db.session.findFirst({
      where: { refreshHash: hash },
      include: { user: { include: { role: true } } },
    });

    if (!session) {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH', message: 'Refresh token inválido.' });
    }

    if (session.revokedAt) {
      await this.revokeAllUserSessions(session.userId);
      await this.audit.write(
        { action: 'REFRESH_REUSE_DETECTED', entityType: 'session', entityId: session.id },
        { tenantId: session.tenantId, userId: session.userId },
      );
      throw new UnauthorizedException({ code: 'REFRESH_REUSE', message: 'Sessão comprometida. Faça login novamente.' });
    }

    if (session.expiresAt.getTime() < Date.now()) {
      await this.revokeSession(session.id);
      throw new UnauthorizedException({ code: 'REFRESH_EXPIRED', message: 'Sessão expirada.' });
    }

    if (!session.user.active || session.user.deletedAt) {
      await this.revokeSession(session.id);
      throw new UnauthorizedException({ code: 'USER_INACTIVE', message: 'Usuário inativo.' });
    }

    const rotated = await this.rotateSession(session);
    const accessToken = await this.signAccessToken(
      session.user.id,
      session.user.tenantId,
      rotated.id,
      session.user.role,
    );

    return { accessToken, refreshToken: rotated.refreshToken };
  }

  async logout(sessionId: string | undefined): Promise<void> {
    if (!sessionId) return;
    await this.revokeSession(sessionId);
    const ctx = getRequestContext();
    await this.audit.write(
      { action: 'LOGOUT', entityType: 'session', entityId: sessionId },
      { tenantId: ctx?.tenantId, userId: ctx?.userId },
    );
  }

  async me(userId: string) {
    return this.db.user.findFirst({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: { select: { id: true, name: true, permissions: true } },
        tenant: { select: { id: true, name: true, slug: true, settings: true } },
      },
    });
  }

  cookieOptions() {
    const env = getEnv();
    return {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/api/auth',
      maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    };
  }

  get refreshTokenCookieName(): string {
    return REFRESH_COOKIE;
  }

  private async signAccessToken(
    userId: string,
    tenantId: string,
    sessionId: string,
    role: { name: string; permissions: string[] },
  ): Promise<string> {
    return this.jwt.sign({
      sub: userId,
      tenantId,
      sessionId,
      role: role.name,
      permissions: role.permissions,
    });
  }

  private async createSession(userId: string, meta: AuthMeta) {
    const env = getEnv();
    const refreshToken = randomToken();
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { tenantId: true },
    });

    const created = await this.db.session.create({
      data: {
        tenantId: user.tenantId,
        userId,
        refreshHash: sha256(refreshToken),
        device: meta.userAgent?.slice(0, 255),
        ip: meta.ip,
        expiresAt,
      } as never,
    });

    return { id: created.id, refreshToken };
  }

  private async rotateSession(session: {
    id: string;
    tenantId: string;
    userId: string;
    device: string | null;
    ip: string | null;
  }): Promise<{ id: string; refreshToken: string }> {
    const env = getEnv();
    const refreshToken = randomToken();

    await this.revokeSession(session.id);

    const created = await this.db.session.create({
      data: {
        tenantId: session.tenantId,
        userId: session.userId,
        refreshHash: sha256(refreshToken),
        device: session.device ?? undefined,
        ip: session.ip ?? undefined,
        expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
      } as never,
    });

    return { id: created.id, refreshToken };
  }

  private async revokeSession(sessionId: string): Promise<void> {
    await this.db.session.updateMany({ where: { id: sessionId }, data: { revokedAt: new Date() } });
  }

  private async revokeAllUserSessions(userId: string): Promise<void> {
    await this.db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
