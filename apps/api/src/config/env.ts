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
  // Super administrador sembrado (ADR 0016). La contraseña NO tiene default:
  // se exige por entorno para que ningún secreto conocido viva en el código
  // (ADR 0015); el seed nunca la imprime y obliga cambio al primer login.
  SUPER_ADMIN_DNI: z.string().min(1).default('1'),
  SUPER_ADMIN_PASSWORD: z
    .string()
    .min(10, 'SUPER_ADMIN_PASSWORD debe tener al menos 10 caracteres (ADR 0015)'),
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
