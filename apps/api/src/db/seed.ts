import { ROLES } from '@fatima/shared';
import { hash } from 'bcryptjs';
import { loadEnv } from '../config/env';
import { createDatabase } from './client';
import { estadoAsistencia, institucion, usuario } from './schema';

// ADR 0015: bcryptjs (JS puro) con coste 12.
const BCRYPT_COST = 12;

const INSTITUCION_NOMBRE = 'Institución Fátima';

// Catálogo de los seis estados de asistencia y sus flags de cómputo (ADR 0007).
// Llegada tarde queda con cómputo pendiente de acuerdo institucional.
const ESTADOS_ASISTENCIA = [
  { codigo: 'presente', nombre: 'Presente', cuentaComoFalta: false, computoPendiente: false, orden: 1 },
  { codigo: 'ausente', nombre: 'Ausente', cuentaComoFalta: true, computoPendiente: false, orden: 2 },
  {
    codigo: 'llegada_tarde',
    nombre: 'Llegada tarde',
    cuentaComoFalta: false,
    computoPendiente: true,
    orden: 3,
  },
  {
    codigo: 'ausente_justificado',
    nombre: 'Ausente justificado',
    cuentaComoFalta: false,
    computoPendiente: false,
    orden: 4,
  },
  {
    codigo: 'ausente_injustificado',
    nombre: 'Ausente injustificado',
    cuentaComoFalta: true,
    computoPendiente: false,
    orden: 5,
  },
  {
    codigo: 'intercambio',
    nombre: 'Intercambio',
    cuentaComoFalta: true,
    computoPendiente: false,
    orden: 6,
  },
] as const;

async function seed(): Promise<void> {
  const env = loadEnv(process.env);
  const { db, pool } = createDatabase(env.DATABASE_URL);

  try {
    const passwordHash = await hash(env.SUPER_ADMIN_PASSWORD, BCRYPT_COST);

    await db.transaction(async (tx) => {
      // INSTITUCION: fila única (ADR 0005); id=1 lo garantiza el CHECK de la tabla.
      await tx
        .insert(institucion)
        .values({ id: 1, nombre: INSTITUCION_NOMBRE })
        .onConflictDoNothing();

      // Super administrador sembrado (ADR 0016): contraseña temporal + cambio
      // forzado al primer login. onConflictDoNothing por DNI lo hace idempotente
      // sin pisar una contraseña ya rotada por el propio administrador.
      await tx
        .insert(usuario)
        .values({
          dni: env.SUPER_ADMIN_DNI,
          nombre: 'Super',
          apellido: 'Administrador',
          rol: ROLES.ADMIN,
          activo: true,
          versionCredenciales: 1,
          debeCambiarContrasena: true,
          passwordHash,
        })
        .onConflictDoNothing({ target: usuario.dni });

      // Catálogo de asistencia (ADR 0007), extensible.
      await tx
        .insert(estadoAsistencia)
        .values(ESTADOS_ASISTENCIA.map((e) => ({ ...e, configurable: true })))
        .onConflictDoNothing({ target: estadoAsistencia.codigo });
    });

    // Resumen sin secretos: nunca se imprime la contraseña ni su hash.
    console.log(
      `Seed aplicado: institución "${INSTITUCION_NOMBRE}", super admin DNI ${env.SUPER_ADMIN_DNI} (rol ${ROLES.ADMIN}, debe_cambiar_contrasena=true), ${String(ESTADOS_ASISTENCIA.length)} estados de asistencia.`,
    );
  } finally {
    await pool.end();
  }
}

seed().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Seed falló: ${message}`);
  process.exit(1);
});
