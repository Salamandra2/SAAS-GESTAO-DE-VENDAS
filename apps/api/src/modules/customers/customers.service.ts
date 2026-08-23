import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA_TOKEN } from '../../prisma/prisma.token';
import type { TenantAwarePrismaClient } from '../../prisma/tenant-extension';
import { AuditService } from '../audit/audit.service';
import { buildPaginated, normalizePagination } from '../../common/utils/pagination';
import type {
  CreateAddressDto,
  CreateCustomerDto,
  CreateZoneDto,
  ListCustomersQueryDto,
  UpdateAddressDto,
  UpdateCustomerDto,
  UpdateZoneDto,
} from './customers.schemas';

@Injectable()
export class CustomersService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: TenantAwarePrismaClient,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListCustomersQueryDto) {
    const pagination = normalizePagination(query.page, query.perPage);
    const where = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.customer.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: pagination.skip,
        take: pagination.take,
        include: { _count: { select: { orders: true } } },
      }),
      this.db.customer.count({ where }),
    ]);
    return buildPaginated(
      rows.map((customer) => ({
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        notes: customer.notes,
        ordersCount: customer._count.orders,
      })),
      total,
      pagination,
    );
  }

  async getById(id: string) {
    const customer = await this.db.customer.findFirst({
      where: { id, deletedAt: null },
      include: {
        addresses: true,
        _count: { select: { orders: true } },
      },
    });
    if (!customer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Cliente não encontrado.' });
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      notes: customer.notes,
      ordersCount: customer._count.orders,
      addresses: customer.addresses.map((address) => this.addressToDto(address)),
    };
  }

  async create(dto: CreateCustomerDto) {
    try {
      const customer = await this.db.customer.create({
        data: {
          name: dto.name,
          phone: dto.phone,
          ...(dto.email ? { email: dto.email } : {}),
          ...(dto.notes ? { notes: dto.notes } : {}),
        } as never,
      });
      await this.audit.write({
        action: 'CUSTOMER_CREATED',
        entityType: 'customer',
        entityId: customer.id,
        after: { name: customer.name, phone: customer.phone },
      });
      return { id: customer.id, name: customer.name, phone: customer.phone };
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'PHONE_TAKEN',
          message: `O telefone "${dto.phone}" já está cadastrado.`,
        });
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateCustomerDto) {
    await this.assertCustomerExists(id);
    try {
      const customer = await this.db.customer.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.email !== undefined ? { email: dto.email || null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes ?? null } : {}),
        } as never,
      });
      await this.audit.write({
        action: 'CUSTOMER_UPDATED',
        entityType: 'customer',
        entityId: id,
        after: { name: customer.name, phone: customer.phone },
      });
      return { id: customer.id };
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException({
          code: 'PHONE_TAKEN',
          message: `O telefone "${dto.phone}" já está cadastrado.`,
        });
      }
      throw error;
    }
  }

  async remove(id: string) {
    const customer = await this.db.customer.findFirst({ where: { id, deletedAt: null } });
    if (!customer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Cliente não encontrado.' });
    await this.db.customer.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.write({
      action: 'CUSTOMER_DELETED',
      entityType: 'customer',
      entityId: id,
      before: { name: customer.name, phone: customer.phone },
    });
    return { id, deleted: true };
  }

  async createAddress(customerId: string, dto: CreateAddressDto) {
    await this.assertCustomerExists(customerId);
    if (dto.deliveryZoneId) await this.assertZoneExists(dto.deliveryZoneId);
    const address = await this.db.customerAddress.create({
      data: {
        customerId,
        street: dto.street,
        isDefault: dto.isDefault,
        ...(dto.label ? { label: dto.label } : {}),
        ...(dto.number ? { number: dto.number } : {}),
        ...(dto.complement ? { complement: dto.complement } : {}),
        ...(dto.district ? { district: dto.district } : {}),
        ...(dto.reference ? { reference: dto.reference } : {}),
        ...(dto.deliveryZoneId ? { deliveryZoneId: dto.deliveryZoneId } : {}),
      } as never,
    });
    if (dto.isDefault) await this.clearOtherDefaults(customerId, address.id);
    await this.audit.write({
      action: 'CUSTOMER_ADDRESS_SAVED',
      entityType: 'customer_address',
      entityId: address.id,
      after: { customerId, street: dto.street },
    });
    return { id: address.id };
  }

  async updateAddress(addressId: string, dto: UpdateAddressDto) {
    const address = await this.db.customerAddress.findFirst({ where: { id: addressId } });
    if (!address) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Endereço não encontrado.' });
    if (dto.deliveryZoneId) await this.assertZoneExists(dto.deliveryZoneId);
    await this.db.customerAddress.update({
      where: { id: addressId },
      data: {
        ...(dto.label !== undefined ? { label: dto.label } : {}),
        ...(dto.street !== undefined ? { street: dto.street } : {}),
        ...(dto.number !== undefined ? { number: dto.number } : {}),
        ...(dto.complement !== undefined ? { complement: dto.complement } : {}),
        ...(dto.district !== undefined ? { district: dto.district } : {}),
        ...(dto.reference !== undefined ? { reference: dto.reference } : {}),
        ...(dto.deliveryZoneId !== undefined ? { deliveryZoneId: dto.deliveryZoneId } : {}),
        ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
      } as never,
    });
    if (dto.isDefault) await this.clearOtherDefaults(address.customerId, addressId);
    await this.audit.write({
      action: 'CUSTOMER_ADDRESS_SAVED',
      entityType: 'customer_address',
      entityId: addressId,
      after: dto as Record<string, unknown>,
    });
    return { id: addressId };
  }

  async removeAddress(addressId: string) {
    const address = await this.db.customerAddress.findFirst({ where: { id: addressId } });
    if (!address) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Endereço não encontrado.' });
    await this.db.customerAddress.delete({ where: { id: addressId } });
    await this.audit.write({
      action: 'CUSTOMER_ADDRESS_DELETED',
      entityType: 'customer_address',
      entityId: addressId,
      before: { customerId: address.customerId },
    });
    return { ok: true };
  }

  private async clearOtherDefaults(customerId: string, keepId: string) {
    await this.db.customerAddress.updateMany({
      where: { customerId, isDefault: true, id: { not: keepId } },
      data: { isDefault: false },
    });
  }

  private async assertCustomerExists(id: string) {
    const customer = await this.db.customer.findFirst({ where: { id, deletedAt: null } });
    if (!customer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Cliente não encontrado.' });
    return customer;
  }

  private async assertZoneExists(id: string) {
    const zone = await this.db.deliveryZone.findFirst({ where: { id } });
    if (!zone) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Zona de entrega não encontrada.' });
    return zone;
  }

  private addressToDto(address: {
    id: string;
    label: string | null;
    street: string;
    number: string | null;
    complement: string | null;
    district: string | null;
    reference: string | null;
    deliveryZoneId: string | null;
    isDefault: boolean;
  }) {
    return {
      id: address.id,
      label: address.label,
      street: address.street,
      number: address.number,
      complement: address.complement,
      district: address.district,
      reference: address.reference,
      deliveryZoneId: address.deliveryZoneId,
      isDefault: address.isDefault,
    };
  }
}
