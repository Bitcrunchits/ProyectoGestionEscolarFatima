import { integer, pgTable, unique } from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { division, materia } from './estructura';

// COMISION = materia + división (invariante 9, DER §2). Vive en el dominio
// programa porque es la unidad que recibe programa, notas, clases y asistencia.
export const comision = pgTable(
  'comision',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    materiaId: integer('materia_id')
      .notNull()
      .references(() => materia.id, { onDelete: 'restrict' }),
    divisionId: integer('division_id')
      .notNull()
      .references(() => division.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [
    unique('comision_materia_division_uq').on(t.materiaId, t.divisionId),
    // Destino de FKs compuestas de clase, columna de nota y asignación (inv. 6, 7).
    unique('comision_id_division_uq').on(t.id, t.divisionId),
  ],
);
