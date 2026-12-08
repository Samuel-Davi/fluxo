import { z } from 'zod'

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
})
export type LoginInput = z.infer<typeof loginInput>

export const tokenResponse = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int(),
})
export type TokenResponse = z.infer<typeof tokenResponse>

export const meResponse = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  timezone: z.string(),
})
export type MeResponse = z.infer<typeof meResponse>
