import { z } from 'zod';

// Vigencias en formato jsonwebtoken: <número><s|m|h|d> (ej. 2h, 30d).
const TTL_PATTERN = /^(\d+)(s|m|h|d)$/;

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
  // Secretos de firma JWT (ADR 0016). Requeridos y sin default: un secreto con
  // valor por defecto en el código es un hallazgo crítico de revisión (R1-001,
  // ADR 0015: «ningún secreto por defecto en el código»). Mínimo 32 caracteres.
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET es requerido y debe tener al menos 32 caracteres'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET es requerido y debe tener al menos 32 caracteres'),
  // Vigencias parametrizables por entorno (ADR 0016: acceso 2h, refresh 30d).
  JWT_ACCESS_TTL: z
    .string()
    .regex(TTL_PATTERN, 'JWT_ACCESS_TTL debe tener formato <número><s|m|h|d>, ej. 2h')
    .default('2h'),
  JWT_REFRESH_TTL: z
    .string()
    .regex(TTL_PATTERN, 'JWT_REFRESH_TTL debe tener formato <número><s|m|h|d>, ej. 30d')
    .default('30d'),
});

export type Env = z.infer<typeof envSchema>;

/** Convierte un TTL '<n><s|m|h|d>' a milisegundos (maxAge de cookies). */
export function ttlToMs(ttl: string): number {
  const match = TTL_PATTERN.exec(ttl);
  if (!match) {
    throw new Error(`TTL inválido: ${ttl} (formato esperado: 30s, 5m, 2h, 30d)`);
  }
  const units: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  const unitKey = match[2];
  if (unitKey === undefined) {
    throw new Error(`TTL inválido: ${ttl} (unidad desconocida)`);
  }
  const unit = units[unitKey];
  if (unit === undefined) {
    throw new Error(`TTL inválido: ${ttl} (unidad desconocida ${String(unitKey)})`);
  }
  return Number(match[1]) * unit;
}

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
