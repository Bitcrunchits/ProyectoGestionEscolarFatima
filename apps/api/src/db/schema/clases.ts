import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { comision } from './comision';
import { division } from './estructura';
import { programaBloque, tema, unidad } from './programa';
import { usuario } from './usuarios';

export const bloqueHorario = pgTable(
  'bloque_horario',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    divisionId: integer('division_id')
      .notNull()
      .references(() => division.id, { onDelete: 'restrict' }),
    diaSemana: smallint('dia_semana').notNull(),
    horaInicio: time('hora_inicio').notNull(),
    duracionMinutos: integer('duracion_minutos').notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('bloque_horario_id_division_uq').on(t.id, t.divisionId),
    unique('bloque_horario_division_dia_hora_uq').on(t.divisionId, t.diaSemana, t.horaInicio),
    check('bloque_horario_dia_semana_check', sql`${t.diaSemana} between 1 and 7`),
    check('bloque_horario_duracion_check', sql`${t.duracionMinutos} > 0`),
  ],
);

export const asignacionHoraria = pgTable(
  'asignacion_horaria',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    bloqueHorarioId: integer('bloque_horario_id')
      .notNull()
      .references(() => bloqueHorario.id, { onDelete: 'restrict' }),
    comisionId: integer('comision_id').notNull(),
    // division_id replica la división del bloque horario para que la FK
    // compuesta verifique que la comisión es de la misma división (inv. 8).
    divisionId: integer('division_id').notNull(),
    vigenciaDesde: date('vigencia_desde').notNull(),
    vigenciaHasta: date('vigencia_hasta'),
    ...timestamps(),
  },
  (t) => [
    unique('asignacion_horaria_bloque_comision_desde_uq').on(
      t.bloqueHorarioId,
      t.comisionId,
      t.vigenciaDesde,
    ),
    // Invariante 8 (base): el bloque de la asignación pertenece a la división
    // declarada (FK compuesta a bloque_horario(id, división)). La coincidencia
    // división del bloque == división de la comisión se valida en servicio,
    // porque PostgreSQL no permite mezclar tablas destino en una sola FK.
    foreignKey({
      name: 'asignacion_horaria_bloque_division_fk',
      columns: [t.bloqueHorarioId, t.divisionId],
      foreignColumns: [bloqueHorario.id, bloqueHorario.divisionId],
    }).onDelete('restrict'),
    // FK simple de comisión: existencia garantizada en la base.
    foreignKey({
      name: 'asignacion_horaria_comision_fk',
      columns: [t.comisionId],
      foreignColumns: [comision.id],
    }).onDelete('restrict'),
    check(
      'asignacion_horaria_vigencia_check',
      sql`${t.vigenciaHasta} is null or ${t.vigenciaHasta} >= ${t.vigenciaDesde}`,
    ),
  ],
);

// CLASE: libro de aula (DER §3). division_id replica la división de la comisión
// para que las FKs compuestas de asistencia (inv. 7) verifiquen la coincidencia.
export const clase = pgTable(
  'clase',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    comisionId: integer('comision_id').notNull(),
    divisionId: integer('division_id').notNull(),
    numero: integer('numero').notNull(),
    fecha: date('fecha').notNull(),
    duracionEfectiva: integer('duracion_efectiva'),
    programaBloqueId: integer('programa_bloque_id').references(() => programaBloque.id, {
      onDelete: 'restrict',
    }),
    unidadId: integer('unidad_id').references(() => unidad.id, { onDelete: 'restrict' }),
    actividadRealizada: text('actividad_realizada'),
    docenteId: integer('docente_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    firma: boolean('firma').notNull().default(false),
    firmaFecha: timestamp('firma_fecha', { withTimezone: true }),
    observaciones: text('observaciones'),
    ...timestamps(),
  },
  (t) => [
    unique('clase_comision_numero_uq').on(t.comisionId, t.numero),
    unique('clase_id_division_uq').on(t.id, t.divisionId),
    // Invariante 7 (base): la clase pertenece a la división de su comisión.
    foreignKey({
      name: 'clase_comision_division_fk',
      columns: [t.comisionId, t.divisionId],
      foreignColumns: [comision.id, comision.divisionId],
    }).onDelete('restrict'),
    // Invariante 8: si la clase declara unidad, pertenece al bloque declarado.
    foreignKey({
      name: 'clase_unidad_bloque_fk',
      columns: [t.unidadId, t.programaBloqueId],
      foreignColumns: [unidad.id, unidad.programaBloqueId],
    }).onDelete('restrict'),
    check(
      'clase_unidad_requiere_bloque_check',
      sql`${t.unidadId} is null or ${t.programaBloqueId} is not null`,
    ),
    check('clase_numero_check', sql`${t.numero} > 0`),
    check(
      'clase_duracion_efectiva_check',
      sql`${t.duracionEfectiva} is null or ${t.duracionEfectiva} > 0`,
    ),
  ],
);

export const claseTema = pgTable(
  'clase_tema',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    claseId: integer('clase_id')
      .notNull()
      .references(() => clase.id, { onDelete: 'restrict' }),
    temaId: integer('tema_id')
      .notNull()
      .references(() => tema.id, { onDelete: 'restrict' }),
    origen: varchar('origen', { length: 20 }).notNull().default('programa'),
    ...timestamps(),
  },
  (t) => [
    unique('clase_tema_clase_tema_uq').on(t.claseId, t.temaId),
    check('clase_tema_origen_check', sql`${t.origen} in ('programa', 'cursada')`),
  ],
);

export const diaSinClase = pgTable(
  'dia_sin_clase',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    divisionId: integer('division_id')
      .notNull()
      .references(() => division.id, { onDelete: 'restrict' }),
    fecha: date('fecha').notNull(),
    motivo: text('motivo'),
    ...timestamps(),
  },
  (t) => [unique('dia_sin_clase_division_fecha_uq').on(t.divisionId, t.fecha)],
);
