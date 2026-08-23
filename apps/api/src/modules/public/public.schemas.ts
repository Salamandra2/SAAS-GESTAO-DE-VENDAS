import { z } from 'zod';

const publicItemSchema = z.object({
  productId: z.string().uuid('Produto inválido'),
  qty: z.number().int().min(1, 'Quantidade mínima 1').max(50),
  notes: z.string().max(200).optional(),
  optionIds: z.array(z.string().uuid('Opção inválida')).max(30).default([]),
});

export const publicOrderSchema = z
  .object({
    slug: z.string().trim().min(1).max(80).optional(),
    tableToken: z.string().trim().min(10).max(120).optional(),
    type: z.enum(['TAKEAWAY', 'QR_TABLE']).default('TAKEAWAY'),
    customerName: z.string().trim().min(1, 'Informe seu nome').max(120),
    customerPhone: z.string().trim().max(20).optional(),
    notes: z.string().max(300).optional(),
    items: z.array(publicItemSchema).min(1, 'Carrinho vazio').max(40),
  })
  .refine((dto) => !!dto.slug || !!dto.tableToken, {
    message: 'Origem do pedido ausente',
    path: ['slug'],
  })
  .refine((dto) => dto.type !== 'QR_TABLE' || !!dto.tableToken, {
    message: 'Pedido por QR Code exige tableToken',
    path: ['tableToken'],
  });

export type PublicOrderDto = z.infer<typeof publicOrderSchema>;
