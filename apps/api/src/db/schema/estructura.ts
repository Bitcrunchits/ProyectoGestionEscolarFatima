import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  pgTable,
  text,
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';

// INSTITUCION: una sola fila (ADR 0005). PK fija en 1 (sin secuencia de
// identity: las secuencias no retroceden con rollback y romperían el CHECK).
export const institucion = pgTable(
  'institucion',
  {
    id: integer('id').primaryKey(),
    nombre: text('nombre').notNull(),
    direccion: text('direccion'),
    telefono: text('telefono'),
    email: text('email'),
    ...timestamps(),
  },
  (t) => [check('institucion_fila_unica_check', sql`${t.id} = 1`)],
);

export const cicloLectivo = pgTable(
  'ciclo_lectivo',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    anio: integer('anio').notNull(),
    estado: varchar('estado', { length: 20 }).notNull().default('abierto'),
    ...timestamps(),
  },
  (t) => [
    unique('ciclo_lectivo_anio_uq').on(t.anio),
    check('ciclo_lectivo_estado_check', sql`${t.estado} in ('abierto', 'cerrado')`),
  ],
);

export const turno = pgTable(
  'turno',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    cicloLectivoId: integer('ciclo_lectivo_id')
      .notNull()
      .references(() => cicloLectivo.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    ...timestamps(),
  },
  (t) => [unique('turno_ciclo_nombre_uq').on(t.cicloLectivoId, t.nombre)],
);

export const cicloFormativo = pgTable(
  'ciclo_formativo',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    turnoId: integer('turno_id')
      .notNull()
      .references(() => turno.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    ...timestamps(),
  },
  (t) => [unique('ciclo_formativo_turno_nombre_uq').on(t.turnoId, t.nombre)],
);

export const curso = pgTable(
  'curso',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    cicloFormativoId: integer('ciclo_formativo_id')
      .notNull()
      .references(() => cicloFormativo.id, { onDelete: 'restrict' }),
    numero: integer('numero').notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('curso_ciclo_formativo_numero_uq').on(t.cicloFormativoId, t.numero),
    check('curso_numero_check', sql`${t.numero} > 0`),
  ],
);

export const division = pgTable(
  'division',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    cursoId: integer('curso_id')
      .notNull()
      .references(() => curso.id, { onDelete: 'restrict' }),
    turnoId: integer('turno_id')
      .notNull()
      .references(() => turno.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('division_curso_turno_nombre_uq').on(t.cursoId, t.turnoId, t.nombre),
    // Destino de FKs compuestas que verifican que la división coincide (inv. 6, 7, 11).
    unique('division_id_curso_uq').on(t.id, t.cursoId),
  ],
);

export const area = pgTable(
  'area',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    nombre: text('nombre').notNull(),
    ...timestamps(),
  },
  (t) => [unique('area_nombre_uq').on(t.nombre)],
);

export const materia = pgTable(
  'materia',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    areaId: integer('area_id')
      .notNull()
      .references(() => area.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    ...timestamps(),
  },
  (t) => [unique('materia_area_nombre_uq').on(t.areaId, t.nombre)],
);
