import { ROLES } from '@fatima/shared';
import { hash } from 'bcryptjs';
import { loadEnv } from '../config/env';
import { createDatabase } from './client';
import { area, estadoAsistencia, institucion, materia, usuario, valorNota } from './schema';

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

// Catálogo valor_nota (T2, S2 de flujo-docente-r211): la escala de la celda
// de Registros, editable por Preceptoría (configurable=true). NE/EXE/LIB y
// AUS sin equivalencia numérica; MB vale 8 (el docente elige 8 o 9 según la
// evidencia); AP equivale a 7. Siembra idempotente por código.
const VALORES_NOTA = [
  { codigo: 'NE', nombre: 'No entrega', equivalenciaNumerica: null, orden: 1 },
  { codigo: 'B', nombre: 'Bien', equivalenciaNumerica: 7, orden: 2 },
  { codigo: 'MB', nombre: 'Muy bien', equivalenciaNumerica: 8, orden: 3 },
  { codigo: 'OP', nombre: 'Óptimo', equivalenciaNumerica: 10, orden: 4 },
  { codigo: 'AUS', nombre: 'Ausente', equivalenciaNumerica: null, orden: 5 },
  { codigo: '7', nombre: '7', equivalenciaNumerica: 7, orden: 6 },
  { codigo: '8', nombre: '8', equivalenciaNumerica: 8, orden: 7 },
  { codigo: '9', nombre: '9', equivalenciaNumerica: 9, orden: 8 },
  { codigo: '10', nombre: '10', equivalenciaNumerica: 10, orden: 9 },
  { codigo: 'AP', nombre: 'Aprobado', equivalenciaNumerica: 7, orden: 10 },
  { codigo: 'EXE', nombre: 'Exceptuado', equivalenciaNumerica: null, orden: 11 },
  { codigo: 'LIB', nombre: 'Libre', equivalenciaNumerica: null, orden: 12 },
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

      // Catálogo valor_nota (T2, S2 de flujo-docente-r211), extensible por
      // Preceptoría; idempotente por código dentro de la misma transacción.
      await tx
        .insert(valorNota)
        .values(VALORES_NOTA.map((v) => ({ ...v, configurable: true })))
        .onConflictDoNothing({ target: valorNota.codigo });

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
      `Seed aplicado: institución "${INSTITUCION_NOMBRE}", super admin DNI ${env.SUPER_ADMIN_DNI} (rol ${ROLES.ADMIN}, debe_cambiar_contrasena=true), ${String(ESTADOS_ASISTENCIA.length)} estados de asistencia, ${String(VALORES_NOTA.length)} valores de nota.${resumenMock}`,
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
