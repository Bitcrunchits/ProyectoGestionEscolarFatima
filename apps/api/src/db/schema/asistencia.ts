import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { clase } from './clases';
import { matricula } from './legajo';
import { usuario } from './usuarios';

// ESTADO_ASISTENCIA: catálogo extensible sembrado con seis estados (ADR 0007).
export const estadoAsistencia = pgTable(
  'estado_asistencia',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    codigo: varchar('codigo', { length: 40 }).notNull(),
    nombre: text('nombre').notNull(),
    cuentaComoFalta: boolean('cuenta_como_falta').notNull().default(false),
    // Llegada tarde: cómputo pendiente de acuerdo institucional (ADR 0007).
    computoPendiente: boolean('computo_pendiente').notNull().default(false),
    configurable: boolean('configurable').notNull().default(true),
    orden: integer('orden').notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    unique('estado_asistencia_codigo_uq').on(t.codigo),
    check('estado_asistencia_codigo_no_vacio_check', sql`length(trim(${t.codigo})) > 0`),
  ],
);

// ASISTENCIA: única por matrícula + clase (invariante 2). Correcciones con
// auditoría de autor, fecha y estado anterior (ADR 0008).
export const asistencia = pgTable(
  'asistencia',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    matriculaId: integer('matricula_id').notNull(),
    claseId: integer('clase_id').notNull(),
    divisionId: integer('division_id').notNull(),
    estadoId: integer('estado_id')
      .notNull()
      .references(() => estadoAsistencia.id, { onDelete: 'restrict' }),
    motivo: text('motivo'),
    medioJustificacion: text('medio_justificacion'),
    fechaJustificacion: date('fecha_justificacion'),
    corregidoPorId: integer('corregido_por_id').references(() => usuario.id, {
      onDelete: 'restrict',
    }),
    corregidoEn: timestamp('corregido_en', { withTimezone: true }),
    estadoAnteriorId: integer('estado_anterior_id').references(() => estadoAsistencia.id, {
      onDelete: 'restrict',
    }),
    ...timestamps(),
  },
  (t) => [
    unique('asistencia_matricula_clase_uq').on(t.matriculaId, t.claseId),
    // Invariante 7: matrícula y clase comparten la misma división.
    foreignKey({
      name: 'asistencia_matricula_division_fk',
      columns: [t.matriculaId, t.divisionId],
      foreignColumns: [matricula.id, matricula.divisionId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'asistencia_clase_division_fk',
      columns: [t.claseId, t.divisionId],
      foreignColumns: [clase.id, clase.divisionId],
    }).onDelete('restrict'),
  ],
);
