import { integer, pgTable, text, unique } from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { clase } from './clases';
import { comisionSaber } from './programa';

export const saberTrabajado = pgTable('saber_trabajado', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  claseId: integer('clase_id')
    .notNull()
    .references(() => clase.id, { onDelete: 'restrict' }),
  descripcion: text('descripcion').notNull(),
  ...timestamps(),
});

export const origenSaber = pgTable(
  'origen_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    saberTrabajadoId: integer('saber_trabajado_id')
      .notNull()
      .references(() => saberTrabajado.id, { onDelete: 'restrict' }),
    comisionSaberId: integer('comision_saber_id')
      .notNull()
      .references(() => comisionSaber.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [unique('origen_saber_trabajo_comision_saber_uq').on(t.saberTrabajadoId, t.comisionSaberId)],
);
