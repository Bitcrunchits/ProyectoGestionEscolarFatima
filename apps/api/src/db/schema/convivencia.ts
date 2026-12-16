import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { clase } from './clases';
import { comision } from './comision';
import { matricula } from './legajo';
import { usuario } from './usuarios';

// OBSERVACION_CONVIVENCIA: alcance del piloto (DER §8).
export const observacionConvivencia = pgTable('observacion_convivencia', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  matriculaId: integer('matricula_id')
    .notNull()
    .references(() => matricula.id, { onDelete: 'restrict' }),
  comisionId: integer('comision_id')
    .notNull()
    .references(() => comision.id, { onDelete: 'restrict' }),
  claseId: integer('clase_id').references(() => clase.id, { onDelete: 'restrict' }),
  autorId: integer('autor_id')
    .notNull()
    .references(() => usuario.id, { onDelete: 'restrict' }),
  hecho: text('hecho').notNull(),
  intervencion: text('intervencion'),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
  ...timestamps(),
});
