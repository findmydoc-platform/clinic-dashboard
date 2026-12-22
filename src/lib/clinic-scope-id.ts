import { z } from "zod"
export const clinicScopeId = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9._~-]+$/u)
