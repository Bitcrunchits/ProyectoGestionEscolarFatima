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
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { comision } from './comision';
import { cicloLectivo, curso, division, materia } from './estructura';
import { usuario } from './usuarios';

export const bloqueContenido = pgTable(
  'bloque_contenido',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    cicloLectivoId: integer('ciclo_lectivo_id')
      .notNull()
      .references(() => cicloLectivo.id, { onDelete: 'restrict' }),
    cicloFormativo: varchar('ciclo_formativo', { length: 50 }).notNull(),
    cuatrimestre: smallint('cuatrimestre').notNull(),
    codigo: varchar('codigo', { length: 20 }).notNull(),
    nombre: text('nombre').notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('bloque_contenido_ciclo_codigo_uq').on(t.cicloLectivoId, t.codigo),
    check('bloque_contenido_cuatrimestre_check', sql`${t.cuatrimestre} in (1, 2)`),
  ],
);

// PROGRAMA_ANUAL: uno por materia + DIVISIÓN + ciclo lectivo (revierte el
// ADR 0011 de programa compartido por año: el usuario pidió que crear en
// 1.1 NO espeje en 1.2, con importación opcional desde otra división del
// mismo año — odd/tasks/config-materias-ajustes.md S3). curso_id se mantiene
// como columna derivada (redundante, derivada de division y sincronizada al
// crear) porque programa_division y las FKs compuestas la anclan.
export const programaAnual = pgTable(
  'programa_anual',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    materiaId: integer('materia_id')
      .notNull()
      .references(() => materia.id, { onDelete: 'restrict' }),
    divisionId: integer('division_id')
      .notNull()
      .references(() => division.id, { onDelete: 'restrict' }),
    cursoId: integer('curso_id')
      .notNull()
      .references(() => curso.id, { onDelete: 'restrict' }),
    cicloLectivoId: integer('ciclo_lectivo_id')
      .notNull()
      .references(() => cicloLectivo.id, { onDelete: 'restrict' }),
    versionReferencia: text('version_referencia'),
    confirmado: boolean('confirmado').notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    unique('programa_anual_materia_division_ciclo_uq').on(
      t.materiaId,
      t.divisionId,
      t.cicloLectivoId,
    ),
    // Destino de la FK compuesta que ancla la activación al mismo curso.
    unique('programa_anual_id_curso_uq').on(t.id, t.cursoId),
  ],
);

// PROGRAMA_DIVISION: activación del programa compartido en cada división del
// año. Las FK compuestas por curso impiden activar un programa en divisiones
// de otro año de cursado.
export const programaDivision = pgTable(
  'programa_division',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    programaAnualId: integer('programa_anual_id').notNull(),
    divisionId: integer('division_id').notNull(),
    cursoId: integer('curso_id').notNull(),
    activa: boolean('activa').notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    unique('programa_division_programa_division_uq').on(t.programaAnualId, t.divisionId),
    foreignKey({
      name: 'programa_division_programa_curso_fk',
      columns: [t.programaAnualId, t.cursoId],
      foreignColumns: [programaAnual.id, programaAnual.cursoId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'programa_division_division_curso_fk',
      columns: [t.divisionId, t.cursoId],
      foreignColumns: [division.id, division.cursoId],
    }).onDelete('restrict'),
  ],
);

export const programaBloque = pgTable(
  'programa_bloque',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    programaAnualId: integer('programa_anual_id')
      .notNull()
      .references(() => programaAnual.id, { onDelete: 'restrict' }),
    bloqueContenidoId: integer('bloque_contenido_id')
      .notNull()
      .references(() => bloqueContenido.id, { onDelete: 'restrict' }),
    orden: integer('orden').notNull().default(0),
    ...timestamps(),
  },
  (t) => [unique('programa_bloque_programa_bloque_contenido_uq').on(t.programaAnualId, t.bloqueContenidoId)],
);

export const unidad = pgTable(
  'unidad',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    programaBloqueId: integer('programa_bloque_id')
      .notNull()
      .references(() => programaBloque.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    letraJerarquia: varchar('letra_jerarquia', { length: 10 }),
    orden: integer('orden').notNull().default(0),
    ...timestamps(),
  },
  // Invariante 8: la unidad pertenece al bloque que la clase declara.
  (t) => [unique('unidad_id_bloque_uq').on(t.id, t.programaBloqueId)],
);

export const tema = pgTable(
  'tema',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    unidadId: integer('unidad_id')
      .notNull()
      .references(() => unidad.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    numeroJerarquia: integer('numero_jerarquia'),
    orden: integer('orden').notNull().default(0),
    ...timestamps(),
  },
  (t) => [unique('tema_unidad_nombre_uq').on(t.unidadId, t.nombre)],
);

export const saber = pgTable(
  'saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    // Ancla de propiedad del saber (ADR 0011, invariante 11): el saber
    // pertenece al PROGRAMA anual y se vincula a uno o más temas vía
    // tema_saber (flujo-docente R2.1.1 S1, L2: multi-vínculo con UN único
    // seguimiento por (matrícula, comisión_saber)).
    programaAnualId: integer('programa_anual_id')
      .notNull()
      .references(() => programaAnual.id, { onDelete: 'restrict' }),
    // Columna LEGACY de la decisión anterior (saber por unidad, DER v9 §5
    // desviado en S1/L1): se conserva NULLABLE para lectura/compatibilidad
    // de datos históricos pero deja de ser requerida y de usarse en el
    // alta/edición — el vínculo real con los contenidos pasa por tema_saber.
    unidadId: integer('unidad_id').references(() => unidad.id, { onDelete: 'restrict' }),
    identificadorEstable: varchar('identificador_estable', { length: 100 }).notNull(),
    texto: text('texto').notNull(),
    // S3 (L2): «nodal mínimo» se renombra «saber prioritario» en terminología
    // y UI; la columna física NO se renombra (la API expone nodalMinimo con
    // alias prioritario en las respuestas).
    nodalMinimo: boolean('nodal_minimo').notNull().default(false),
    revisionActual: integer('revision_actual').notNull().default(1),
    ...timestamps(),
  },
  // Invariante 10: el saber conserva identificador estable único.
  (t) => [unique('saber_identificador_estable_uq').on(t.identificadorEstable)],
);

export const temaSaber = pgTable(
  'tema_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    temaId: integer('tema_id')
      .notNull()
      .references(() => tema.id, { onDelete: 'restrict' }),
    saberId: integer('saber_id')
      .notNull()
      .references(() => saber.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [unique('tema_saber_tema_saber_uq').on(t.temaId, t.saberId)],
);

export const casillaUnidadDivision = pgTable(
  'casilla_unidad_division',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    programaDivisionId: integer('programa_division_id')
      .notNull()
      .references(() => programaDivision.id, { onDelete: 'restrict' }),
    unidadId: integer('unidad_id')
      .notNull()
      .references(() => unidad.id, { onDelete: 'restrict' }),
    activa: boolean('activa').notNull().default(false),
    ...timestamps(),
  },
  (t) => [unique('casilla_unidad_division_uq').on(t.programaDivisionId, t.unidadId)],
);

export const casillaTemaDivision = pgTable(
  'casilla_tema_division',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    programaDivisionId: integer('programa_division_id')
      .notNull()
      .references(() => programaDivision.id, { onDelete: 'restrict' }),
    temaId: integer('tema_id')
      .notNull()
      .references(() => tema.id, { onDelete: 'restrict' }),
    activa: boolean('activa').notNull().default(false),
    ...timestamps(),
  },
  (t) => [unique('casilla_tema_division_uq').on(t.programaDivisionId, t.temaId)],
);

export const avanceTema = pgTable(
  'avance_tema',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    comisionId: integer('comision_id')
      .notNull()
      .references(() => comision.id, { onDelete: 'restrict' }),
    temaId: integer('tema_id')
      .notNull()
      .references(() => tema.id, { onDelete: 'restrict' }),
    estado: varchar('estado', { length: 30 }).notNull(),
    fecha: date('fecha').notNull(),
    ...timestamps(),
  },
  (t) => [unique('avance_tema_comision_tema_uq').on(t.comisionId, t.temaId)],
);

export const propuestaSaber = pgTable('propuesta_saber', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  programaAnualId: integer('programa_anual_id')
    .notNull()
    .references(() => programaAnual.id, { onDelete: 'restrict' }),
  // T3 (S6): tema opcional — la propuesta nace del libro/Registros sin un
  // tema puntual; el vínculo se completa al resolver (alta o vínculo).
  temaId: integer('tema_id').references(() => tema.id, { onDelete: 'restrict' }),
  texto: text('texto').notNull(),
  autorId: integer('autor_id')
    .notNull()
    .references(() => usuario.id, { onDelete: 'restrict' }),
  origen: varchar('origen', { length: 30 }).notNull(),
  estadoRevision: varchar('estado_revision', { length: 30 }).notNull().default('pendiente'),
  saberId: integer('saber_id').references(() => saber.id, { onDelete: 'restrict' }),
  ...timestamps(),
});

// COMISION_SABER: confirma que el saber del programa se aplica a la comisión.
export const comisionSaber = pgTable(
  'comision_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    comisionId: integer('comision_id')
      .notNull()
      .references(() => comision.id, { onDelete: 'restrict' }),
    saberId: integer('saber_id')
      .notNull()
      .references(() => saber.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [unique('comision_saber_comision_saber_uq').on(t.comisionId, t.saberId)],
);
