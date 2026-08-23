import { Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { argon2id, hash } from 'argon2';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import { buildPaginated, normalizePagination } from '../../common/utils/pagination';
import { getRequestContext } from '../../common/context/request-context';
import type { CreateUserDto, ListUsersQuery, UpdateUserDto } from './users.schemas';

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  active: true,
  createdAt: true,
  role: { select: { id: true, name: true } },
} as const;

@Injectable()
export class UsersService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQuery) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' as const } },
            { email: { contains: query.search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [items, total] = await this.db.$transaction([
      this.db.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.db.user.count({ where }),
    ]);

    return buildPaginated(items, total, pagination);
  }

  async create(dto: CreateUserDto) {
    await this.assertRoleInTenant(dto.roleId);

    const passwordHash = await hash(dto.password, { type: argon2id });
    const user = await this.db.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        passwordHash,
        phone: dto.phone,
        roleId: dto.roleId,
      } as never,
      select: USER_SELECT,
    });

    await this.audit.write({
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: user.id,
      after: { name: user.name, email: user.email, roleId: dto.roleId },
    });

    return user;
  }

  async update(id: string, dto: UpdateUserDto) {
    const existing = await this.findOrFail(id);

    if (dto.active === false && existing.id === getRequestContext()?.userId) {
      throw new UnprocessableEntityException({
        code: 'SELF_DEACTIVATION',
        message: 'Você não pode desativar seu próprio usuário.',
      });
    }
    if (dto.roleId) await this.assertRoleInTenant(dto.roleId);

    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.roleId !== undefined) data.roleId = dto.roleId;
    if (dto.password !== undefined) data.passwordHash = await hash(dto.password, { type: argon2id });

    const updated = await this.db.user.update({ where: { id }, data, select: USER_SELECT });

    await this.audit.write({
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: id,
      before: sanitizeSnapshot(existing as unknown as Record<string, unknown>),
      after: sanitizeSnapshot(updated as unknown as Record<string, unknown>),
    });

    return updated;
  }

  async remove(id: string) {
    const existing = await this.findOrFail(id);

    if (existing.id === getRequestContext()?.userId) {
      throw new UnprocessableEntityException({
        code: 'SELF_DELETION',
        message: 'Você não pode excluir seu próprio usuário.',
      });
    }

    await this.db.user.update({
      where: { id },
      data: { deletedAt: new Date(), active: false },
      select: USER_SELECT,
    });

    await this.audit.write({
      action: 'USER_DELETED',
      entityType: 'user',
      entityId: id,
      before: sanitizeSnapshot(existing as unknown as Record<string, unknown>),
    });

    return null;
  }

  private async findOrFail(id: string) {
    const user = await this.db.user.findFirst({
      where: { id },
      include: { role: { select: { name: true } } },
    });
    if (!user) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Usuário não encontrado.' });
    }
    return user;
  }

  private async assertRoleInTenant(roleId: string): Promise<void> {
    const ctx = getRequestContext();
    const role = await this.db.role.findFirst({ where: { id: roleId } });
    if (!role || (ctx?.tenantId && role.tenantId !== null && role.tenantId !== ctx.tenantId)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_ROLE',
        message: 'Papel inválido para esta empresa.',
      });
    }
  }
}

function sanitizeSnapshot(user: Record<string, unknown>): Record<string, unknown> {
  const clone = { ...user };
  delete clone['passwordHash'];
  delete clone['role'];
  return clone;
}
