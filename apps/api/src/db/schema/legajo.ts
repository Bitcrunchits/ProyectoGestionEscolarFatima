import { sql } from 'drizzle-orm';
import { check, date, integer, pgTable, text, unique, varchar } from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { division, institucion } from './estructura';

export const alumno = pgTable('alumno', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  nombre: text('nombre').notNull(),
  apellido: text('apellido').notNull(),
  ...timestamps(),
});

export const legajo = pgTable(
  'legajo',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    alumnoId: integer('alumno_id')
      .notNull()
      .references(() => alumno.id, { onDelete: 'restrict' }),
    institucionId: integer('institucion_id')
      .notNull()
      .references(() => institucion.id, { onDelete: 'restrict' }),
    numero: varchar('numero', { length: 50 }).notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('legajo_alumno_institucion_uq').on(t.alumnoId, t.institucionId),
    unique('legajo_institucion_numero_uq').on(t.institucionId, t.numero),
  ],
);

// Matrícula: la división determina el ciclo lectivo; el cambio de división
// conserva ambos tramos (DER §1).
export const matricula = pgTable(
  'matricula',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    legajoId: integer('legajo_id')
      .notNull()
      .references(() => legajo.id, { onDelete: 'restrict' }),
    divisionId: integer('division_id')
      .notNull()
      .references(() => division.id, { onDelete: 'restrict' }),
    vigenciaDesde: date('vigencia_desde').notNull(),
    vigenciaHasta: date('vigencia_hasta'),
    ...timestamps(),
  },
  (t) => [
    // Destino de FKs compuestas de asistencia y notas (invariantes 6 y 7).
    unique('matricula_id_division_uq').on(t.id, t.divisionId),
    check(
      'matricula_vigencia_check',
      sql`${t.vigenciaHasta} is null or ${t.vigenciaHasta} >= ${t.vigenciaDesde}`,
    ),
  ],
);
