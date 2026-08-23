import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import type { CreateZoneDto, UpdateZoneDto } from './delivery.schemas';

@Injectable()
export class DeliveryService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async listZones() {
    const zones = await this.db.deliveryZone.findMany({
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    return zones.map((zone) => this.zoneToDto(zone));
  }

  async createZone(dto: CreateZoneDto) {
    try {
      const zone = await this.db.deliveryZone.create({
        data: {
          name: dto.name,
          fee: dto.fee,
          active: dto.active,
          position: dto.position,
          ...(dto.minOrderValue !== undefined ? { minOrderValue: dto.minOrderValue } : {}),
          ...(dto.etaMinutes !== undefined ? { etaMinutes: dto.etaMinutes } : {}),
          ...(dto.freeAbove !== undefined ? { freeAbove: dto.freeAbove } : {}),
        } as never,
      });
      await this.audit.write({
        action: 'DELIVERY_ZONE_SAVED',
        entityType: 'delivery_zone',
        entityId: zone.id,
        after: { name: zone.name, fee: Number(zone.fee) },
      });
      return { id: zone.id };
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'ZONE_NAME_TAKEN',
          message: `A zona "${dto.name}" já existe.`,
        });
      }
      throw error;
    }
  }

  async updateZone(id: string, dto: UpdateZoneDto) {
    await this.assertZoneExists(id);
    try {
      await this.db.deliveryZone.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.fee !== undefined ? { fee: dto.fee } : {}),
          ...(dto.minOrderValue !== undefined ? { minOrderValue: dto.minOrderValue } : {}),
          ...(dto.etaMinutes !== undefined ? { etaMinutes: dto.etaMinutes } : {}),
          ...(dto.freeAbove !== undefined ? { freeAbove: dto.freeAbove } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
          ...(dto.position !== undefined ? { position: dto.position } : {}),
        } as never,
      });
      await this.audit.write({
        action: 'DELIVERY_ZONE_SAVED',
        entityType: 'delivery_zone',
        entityId: id,
        after: dto as Record<string, unknown>,
      });
      return { id };
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'ZONE_NAME_TAKEN',
          message: `A zona "${dto.name}" já existe.`,
        });
      }
      throw error;
    }
  }

  async removeZone(id: string) {
    const zone = await this.db.deliveryZone.findFirst({ where: { id } });
    if (!zone) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Zona não encontrada.' });
    const inUse = await this.db.order.findFirst({ where: { deliveryZoneId: id } });
    if (inUse) {
      throw new ConflictException({
        code: 'ZONE_IN_USE',
        message: 'Zona com pedidos associados não pode ser removida. Desative-a.',
      });
    }
    await this.db.deliveryZone.delete({ where: { id } });
    await this.audit.write({
      action: 'DELIVERY_ZONE_DELETED',
      entityType: 'delivery_zone',
      entityId: id,
      before: { name: zone.name },
    });
    return { ok: true };
  }

  private async assertZoneExists(id: string) {
    const zone = await this.db.deliveryZone.findFirst({ where: { id } });
    if (!zone) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Zona não encontrada.' });
    return zone;
  }

  private zoneToDto(zone: {
    id: string;
    name: string;
    fee: unknown;
    minOrderValue: unknown;
    etaMinutes: number | null;
    freeAbove: unknown;
    active: boolean;
    position: number;
  }) {
    return {
      id: zone.id,
      name: zone.name,
      fee: Number(zone.fee),
      minOrderValue: zone.minOrderValue !== null ? Number(zone.minOrderValue) : null,
      etaMinutes: zone.etaMinutes,
      freeAbove: zone.freeAbove !== null ? Number(zone.freeAbove) : null,
      active: zone.active,
      position: zone.position,
    };
  }
}
