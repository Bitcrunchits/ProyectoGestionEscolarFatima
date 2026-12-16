import { z } from 'zod';

/**
 * Configuración de entorno validada al arranque (ADR 0014: fail-fast).
 * Un entorno inválido impide que la API levante: los errores de config
 * se detectan en el boot, no en producción.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'pilot', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL es requerido para iniciar la API'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    // Mensaje claro de qué falta; sin volcar secretos al log.
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Configuración de entorno inválida — ${issues}`);
  }
  return parsed.data;
}
