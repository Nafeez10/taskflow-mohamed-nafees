import { z } from 'zod';

export const registerBodySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username cannot exceed 30 characters')
    .regex(
      /^[a-z0-9_.-]+$/,
      'Username must be lowercase and may only contain letters, numbers, _, ., and -',
    ),
  email: z.string().trim().email('Invalid email address').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  inviteToken: z.string().trim().min(16).optional(),
});

export const loginBodySchema = z.object({
  emailOrUsername: z.string().trim().min(1, 'Email or Username is required'),
  password: z.string().min(1, 'Password is required'),
});

export const verifyEmailBodySchema = z.object({
  token: z.string().trim().min(16, 'Verification token is required'),
});

export type RegisterInput = z.infer<typeof registerBodySchema>;
export type LoginInput = z.infer<typeof loginBodySchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailBodySchema>;

