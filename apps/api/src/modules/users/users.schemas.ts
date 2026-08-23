import { z } from 'zod';

export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Nome deve ter ao menos 2 caracteres').max(120),
  email: z.string().email('E-mail inválido').toLowerCase(),
  password: z.string().min(8, 'Senha deve ter ao menos 8 caracteres').max(72),
  phone: z.string().trim().min(6).max(30).optional(),
  roleId: z.string().uuid('roleId inválido'),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(6).max(30).nullish(),
    active: z.boolean().optional(),
    roleId: z.string().uuid().optional(),
    password: z.string().min(8).max(72).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'Nenhum campo informado' });

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
