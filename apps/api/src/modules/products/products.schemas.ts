import { z } from 'zod';

export const PRODUCT_TYPES = ['SIMPLE', 'COMBO'] as const;

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(80),
  position: z.number().int().min(0).max(999).optional(),
  active: z.boolean().optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

const productBaseSchema = z.object({
  categoryId: z.string().uuid('Categoria inválida').nullable().optional(),
  type: z.enum(PRODUCT_TYPES).default('SIMPLE'),
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  description: z.string().max(500).optional(),
  imageUrl: z.string().url('URL inválida').max(500).optional().or(z.literal('')),
  price: z.number().positive('Preço deve ser maior que zero').max(100_000_000),
  promoPrice: z.number().positive().max(100_000_000).nullable().optional(),
  sku: z.string().trim().max(40).optional(),
  prepTimeMin: z.number().int().min(1).max(600).optional(),
  trackStock: z.boolean().default(false),
  active: z.boolean().default(true),
});

export const createProductSchema = productBaseSchema.refine(
  (dto) => !dto.promoPrice || dto.promoPrice < dto.price,
  {
    message: 'Preço promocional deve ser menor que o preço normal',
    path: ['promoPrice'],
  },
);

export const updateProductSchema = productBaseSchema.partial().extend({
  available: z.boolean().optional(),
});

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  active: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const saveRecipeSchema = z.object({
  name: z.string().trim().min(1).max(120).default('Padrão'),
  items: z
    .array(
      z.object({
        ingredientId: z.string().uuid('Ingrediente inválido'),
        qty: z.number().positive('Quantidade deve ser maior que zero').max(1_000_000),
      }),
    )
    .max(100)
    .refine(
      (items) => items.length === new Set(items.map((i) => i.ingredientId)).size,
      { message: 'Ingrediente repetido na receita', path: ['items'] },
    ),
});

const optionGroupBaseSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  selection: z.enum(['SINGLE', 'MULTIPLE']).default('SINGLE'),
  required: z.boolean().default(false),
  minSelect: z.number().int().min(0).max(30).default(0),
  maxSelect: z.number().int().min(1).max(30).nullable().optional(),
  position: z.number().int().min(0).max(999).default(0),
  active: z.boolean().default(true),
});

export const createOptionGroupSchema = optionGroupBaseSchema.refine(
  (dto) => dto.selection === 'SINGLE' || !dto.required || dto.minSelect >= 1,
  { message: 'Grupo obrigatório múltiplo exige minSelect >= 1', path: ['minSelect'] },
);

export const updateOptionGroupSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(120).optional(),
  selection: z.enum(['SINGLE', 'MULTIPLE']).optional(),
  required: z.boolean().optional(),
  minSelect: z.number().int().min(0).max(30).optional(),
  maxSelect: z.number().int().min(1).max(30).nullable().optional(),
  position: z.number().int().min(0).max(999).optional(),
  active: z.boolean().optional(),
});

export const createProductOptionSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(120),
  extraPrice: z.number().min(0, 'Preço adicional não pode ser negativo').max(100_000_000).default(0),
  isDefault: z.boolean().default(false),
  position: z.number().int().min(0).max(999).default(0),
  active: z.boolean().default(true),
});

export const updateProductOptionSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').max(120).optional(),
  extraPrice: z.number().min(0).max(100_000_000).optional(),
  isDefault: z.boolean().optional(),
  position: z.number().int().min(0).max(999).optional(),
  active: z.boolean().optional(),
});

export type CreateOptionGroupDto = z.infer<typeof createOptionGroupSchema>;
export type UpdateOptionGroupDto = z.infer<typeof updateOptionGroupSchema>;
export type CreateProductOptionDto = z.infer<typeof createProductOptionSchema>;
export type UpdateProductOptionDto = z.infer<typeof updateProductOptionSchema>;

export type CreateCategoryDto = z.infer<typeof createCategorySchema>;
export type UpdateCategoryDto = z.infer<typeof updateCategorySchema>;
export type CreateProductDto = z.infer<typeof createProductSchema>;
export type UpdateProductDto = z.infer<typeof updateProductSchema>;
export type ListProductsQueryDto = z.infer<typeof listProductsQuerySchema>;
export type SaveRecipeDto = z.infer<typeof saveRecipeSchema>;
