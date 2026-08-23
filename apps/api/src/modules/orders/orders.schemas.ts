import { z } from 'zod';

const paymentSchema = z
  .object({
    method: z.enum(['CASH', 'CARD_CREDIT', 'CARD_DEBIT', 'PIX', 'TRANSFER']),
    amount: z.number().positive('Valor do pagamento inválido').max(100_000_000),
    receivedAmount: z.number().positive().max(100_000_000).optional(),
  })
  .refine(
    (p) => p.method !== 'CASH' || p.receivedAmount === undefined || p.receivedAmount >= p.amount,
    { message: 'Valor recebido menor que o pagamento', path: ['receivedAmount'] },
  );

const orderItemSchema = z.object({
  productId: z.string().uuid('Produto inválido'),
  qty: z.number().int().min(1, 'Quantidade mínima 1').max(999),
  notes: z.string().max(200).optional(),
  optionIds: z.array(z.string().uuid('Opção inválida')).max(30).default([]),
});

export const createOrderSchema = z
  .object({
    type: z.enum(['COUNTER', 'TAKEAWAY', 'DELIVERY', 'TABLE', 'TICKET']).default('COUNTER'),
    tableId: z.string().uuid('Mesa inválida').optional(),
    items: z.array(orderItemSchema).default([]),
    discountAmount: z.number().min(0).max(100_000_000).optional(),
    discountReason: z.string().max(200).optional(),
    payments: z.array(paymentSchema).max(4).default([]),
    customerName: z.string().max(120).optional(),
    customerPhone: z.string().max(20).optional(),
    notes: z.string().max(300).optional(),
    customerId: z.string().uuid('Cliente inválido').optional(),
    deliveryZoneId: z.string().uuid('Zona inválida').optional(),
    addressId: z.string().uuid('Endereço inválido').optional(),
    promotionId: z.string().uuid('Promoção inválida').optional(),
    couponCode: z.string().trim().min(2).max(30).optional(),
  })
  .refine((dto) => dto.items.length > 0 || dto.type === 'TABLE' || dto.type === 'TICKET', {
    message: 'Adicione pelo menos um item',
    path: ['items'],
  })
  .refine((dto) => dto.type !== 'TABLE' || !!dto.tableId, {
    message: 'Pedido de mesa exige tableId',
    path: ['tableId'],
  })
  .refine((dto) => dto.type !== 'DELIVERY' || (!!dto.customerId && !!dto.deliveryZoneId), {
    message: 'Pedido de entrega exige cliente e zona de entrega',
    path: ['deliveryZoneId'],
  })
  .refine((dto) => !dto.discountAmount || dto.discountAmount === 0 || !!dto.discountReason, {
    message: 'Desconto exige motivo',
    path: ['discountReason'],
  })
  .refine((dto) => dto.payments.length === 0 || Math.abs(dto.payments.reduce((sum, p) => sum + p.amount, 0)) > 0, {
    message: 'Pagamento inválido',
  });

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED'])
    .optional(),
  type: z.enum(['COUNTER', 'TABLE', 'TICKET', 'DELIVERY', 'TAKEAWAY']).optional(),
  tableId: z.string().uuid().optional(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().min(3, 'Informe o motivo do cancelamento').max(200),
});

export const updateStatusSchema = z.object({
  status: z.enum(['CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED']),
});

export const addItemsSchema = z.object({
  items: z.array(orderItemSchema).min(1, 'Adicione pelo menos um item'),
});

export const payOrderSchema = z.object({
  payments: z.array(paymentSchema).min(1).max(4),
});

export const TRANSITION_MAP: Record<string, string[]> = {
  PENDING: ['CONFIRMED', 'PREPARING', 'READY'],
  CONFIRMED: ['PREPARING', 'READY'],
  PREPARING: ['READY'],
  READY: ['OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'COMPLETED'],
  DELIVERED: ['COMPLETED'],
};

export const TERMINAL_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'REFUSED']);

export type CreateOrderDto = z.infer<typeof createOrderSchema>;
export type ListOrdersQueryDto = z.infer<typeof listOrdersQuerySchema>;
export type CancelOrderDto = z.infer<typeof cancelOrderSchema>;
export type UpdateStatusDto = z.infer<typeof updateStatusSchema>;
export type AddItemsDto = z.infer<typeof addItemsSchema>;
export type PayOrderDto = z.infer<typeof payOrderSchema>;
