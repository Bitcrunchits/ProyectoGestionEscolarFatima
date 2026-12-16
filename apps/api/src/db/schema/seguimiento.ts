import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  uniqueIndex,
  varchar,
  timestamp,
} from 'drizzle-orm/pg-core';
import { estadoSeguimientoEnum, origenEvidenciaEnum, timestamps } from './common';
import { matricula } from './legajo';
import { comisionSaber } from './programa';
import { usuario } from './usuarios';

// SEGUIMIENTO_SABER: único estado vigente por matrícula + saber de la comisión
// (invariante 3, índice único parcial sobre vigente). La recuperación posterior
// cambia el vigente y la celda anterior queda en historial.
export const seguimientoSaber = pgTable(
  'seguimiento_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    matriculaId: integer('matricula_id')
      .notNull()
      .references(() => matricula.id, { onDelete: 'restrict' }),
    comisionSaberId: integer('comision_saber_id')
      .notNull()
      .references(() => comisionSaber.id, { onDelete: 'restrict' }),
    estado: estadoSeguimientoEnum('estado').notNull().default('sin_evaluar'),
    fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
    docenteId: integer('docente_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    // Última evidencia: referencia débil sin FK para evitar el ciclo
    // seguimiento_saber <-> evidencia_saber; la integridad la mantiene el servicio.
    evidenciaId: integer('evidencia_id'),
    vigente: boolean('vigente').notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('seguimiento_saber_vigente_uq')
      .on(t.matriculaId, t.comisionSaberId)
      .where(sql`${t.vigente} = true`),
    index('seguimiento_saber_matricula_idx').on(t.matriculaId),
  ],
);

// EVIDENCIA_SABER: origen polimórfico (tipo + id) según data-model.md.
export const evidenciaSaber = pgTable(
  'evidencia_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    seguimientoId: integer('seguimiento_id')
      .notNull()
      .references(() => seguimientoSaber.id, { onDelete: 'restrict' }),
    origenTipo: origenEvidenciaEnum('origen_tipo').notNull(),
    origenId: integer('origen_id').notNull(),
    fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
    resultado: varchar('resultado', { length: 50 }).notNull(),
    ...timestamps(),
  },
  (t) => [index('evidencia_saber_origen_idx').on(t.origenTipo, t.origenId)],
);
