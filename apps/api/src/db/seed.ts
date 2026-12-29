import { ROLES } from '@fatima/shared';
import { hash } from 'bcryptjs';
import { loadEnv } from '../config/env';
import { createDatabase } from './client';
import { area, estadoAsistencia, institucion, materia, usuario } from './schema';

// ADR 0015: bcryptjs (JS puro) con coste 12.
const BCRYPT_COST = 12;

const INSTITUCION_NOMBRE = 'Institución Fátima';

// S2 (preceptoria-y-edicion): mock institucional de áreas y materias para
// que Preceptoría asigne comisiones desde la pantalla de Asignaciones. No se
// siembran comisiones ni asignaciones: las crea el preceptor en la UI.
const AREAS_MOCK = ['Ciencias Naturales', 'Matemática', 'Humanidades'] as const;
const MATERIAS_MOCK = [
  { area: 'Ciencias Naturales', nombre: 'Biología' },
  { area: 'Ciencias Naturales', nombre: 'Ciencia de la Tierra 1' },
  { area: 'Matemática', nombre: 'Matemáticas 1' },
  { area: 'Humanidades', nombre: 'Filosofía' },
] as const;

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

  // Ids creados en ESTA corrida (segunda corrida idempotente → vacío).
  const areasCreadas: Array<{ id: number; nombre: string }> = [];
  const materiasCreadas: Array<{ id: number; nombre: string }> = [];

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

      // S2: áreas del mock — area_nombre_uq permite onConflictDoNothing.
      const areasInsertadas = await tx
        .insert(area)
        .values(AREAS_MOCK.map((nombre) => ({ nombre })))
        .onConflictDoNothing({ target: area.nombre })
        .returning({ id: area.id, nombre: area.nombre });
      areasCreadas.push(...areasInsertadas);

      // S2: materias del mock. materia no tiene unicidad por nombre solo
      // (la uq es área+nombre): se insertan solo las que faltan, dentro de
      // la misma transacción, para que la corrida sea idempotente.
      const areasActuales = await tx.select({ id: area.id, nombre: area.nombre }).from(area);
      const areaPorNombre = new Map(areasActuales.map((a) => [a.nombre, a.id] as const));
      const nombresExistentes = new Set(
        (await tx.select({ nombre: materia.nombre }).from(materia)).map((m) => m.nombre),
      );
      const materiasFaltantes = MATERIAS_MOCK.flatMap((m) => {
        if (nombresExistentes.has(m.nombre)) {
          return []; // idempotente: solo inserta las ausentes por nombre
        }
        const areaId = areaPorNombre.get(m.area);
        // El área acaba de asegurarse arriba: solo INSERT si existe.
        return areaId === undefined ? [] : [{ areaId, nombre: m.nombre }];
      });
      if (materiasFaltantes.length > 0) {
        const insertadas = await tx
          .insert(materia)
          .values(materiasFaltantes)
          .returning({ id: materia.id, nombre: materia.nombre });
        materiasCreadas.push(...insertadas);
      }
    });

    // Resumen sin secretos: nunca se imprime la contraseña ni su hash.
    const resumenMock =
      areasCreadas.length === 0 && materiasCreadas.length === 0
        ? ' mock de áreas/materias ya aplicado (nada nuevo).'
        : ` áreas creadas: ${areasCreadas.map((a) => `${a.nombre} (id ${String(a.id)})`).join(', ') || '—'}; materias creadas: ${materiasCreadas.map((m) => `${m.nombre} (id ${String(m.id)})`).join(', ') || '—'}.`;
    console.log(
      `Seed aplicado: institución "${INSTITUCION_NOMBRE}", super admin DNI ${env.SUPER_ADMIN_DNI} (rol ${ROLES.ADMIN}, debe_cambiar_contrasena=true), ${String(ESTADOS_ASISTENCIA.length)} estados de asistencia.${resumenMock}`,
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
