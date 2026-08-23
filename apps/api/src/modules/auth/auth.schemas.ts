import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido').toLowerCase(),
  password: z.string().min(1, 'Senha obrigatória'),
});

export const refreshSchema = z.preprocess(
  (value) => value ?? {},
  z.object({
    refreshToken: z.string().min(10).optional(),
  }),
);

export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;
