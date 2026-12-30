import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common';
import { comision } from './comision';
import { matricula } from './legajo';
import { comisionSaber, programaBloque } from './programa';
import { usuario } from './usuarios';

export const loteImportacionNotas = pgTable('lote_importacion_notas', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  comisionId: integer('comision_id')
    .notNull()
    .references(() => comision.id, { onDelete: 'restrict' }),
  origen: varchar('origen', { length: 30 }).notNull(),
  archivoRef: text('archivo_ref'),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
  estado: varchar('estado', { length: 30 }).notNull().default('pendiente'),
  ...timestamps(),
});

// STAGING_IMPORTACION: único uso de JSONB junto a AUDIT_LOG.detalle (ADR 0004).
export const stagingImportacion = pgTable('staging_importacion', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  loteId: integer('lote_id')
    .notNull()
    .references(() => loteImportacionNotas.id, { onDelete: 'cascade' }),
  payload: jsonb('payload').notNull(),
  estado: varchar('estado', { length: 30 }).notNull().default('pendiente'),
  ...timestamps(),
});

export const columnaNota = pgTable(
  'columna_nota',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    comisionId: integer('comision_id').notNull(),
    divisionId: integer('division_id').notNull(),
    identificadorEstable: varchar('identificador_estable', { length: 100 }).notNull(),
    encabezado: text('encabezado').notNull(),
    tipoDato: varchar('tipo_dato', { length: 30 }).notNull(),
    escala: text('escala'),
    periodo: text('periodo'),
    orden: integer('orden').notNull().default(0),
    // Registros (DER §4, CB1): fecha de la evaluación y etiqueta al bloque
    // del cuatrimestre del programa de la comisión (S1 de
    // saberes-y-trayectoria: la evaluación se etiqueta al bloque).
    fecha: date('fecha', { mode: 'string' }).notNull(),
    // S4 (flujo-docente R2.1.1, «1.4»): hora del examen — opcional: la
    // columna puede crearse solo con la fecha y reeditarse después. Las
    // columnas existentes quedan null.
    hora: time('hora'),
    programaBloqueId: integer('programa_bloque_id')
      .notNull()
      .references(() => programaBloque.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [
    unique('columna_nota_comision_identificador_uq').on(t.comisionId, t.identificadorEstable),
    unique('columna_nota_id_division_uq').on(t.id, t.divisionId),
    foreignKey({
      name: 'columna_nota_comision_division_fk',
      columns: [t.comisionId, t.divisionId],
      foreignColumns: [comision.id, comision.divisionId],
    }).onDelete('restrict'),
  ],
);

// REGISTRO_NOTA: único valor vigente por matrícula + columna (invariante 1,
// índice único parcial sobre vigente). Invariante 6: la columna pertenece a una
// comisión de la misma división que la matrícula.
export const registroNota = pgTable(
  'registro_nota',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    matriculaId: integer('matricula_id').notNull(),
    columnaId: integer('columna_id').notNull(),
    loteId: integer('lote_id').references(() => loteImportacionNotas.id, { onDelete: 'restrict' }),
    divisionId: integer('division_id').notNull(),
    valor: text('valor').notNull(),
    tipoValor: varchar('tipo_valor', { length: 30 }).notNull(),
    vigente: boolean('vigente').notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('registro_nota_vigente_uq')
      .on(t.matriculaId, t.columnaId)
      .where(sql`${t.vigente} = true`),
    index('registro_nota_matricula_idx').on(t.matriculaId),
    foreignKey({
      name: 'registro_nota_columna_division_fk',
      columns: [t.columnaId, t.divisionId],
      foreignColumns: [columnaNota.id, columnaNota.divisionId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'registro_nota_matricula_division_fk',
      columns: [t.matriculaId, t.divisionId],
      foreignColumns: [matricula.id, matricula.divisionId],
    }).onDelete('restrict'),
  ],
);

// VALOR_NOTA (flujo-docente R2.1.1 S2): catálogo de la escala de la celda de
// Registros — NE, B, MB, OP, AUS, 7, 8, 9, 10, AP, EXE, LIB — sembrado e
// idempotente, editable por Preceptoría (renombrar/desactivar) y extensible
// con los valores que la institución agregue. equivalencia_numerica es la
// nota numérica equivalente para informes (NE/EXE/LIB/AUS sin equivalencia).
// registro_nota.valor guarda el código; el borrado es lógico (activo=false)
// cuando el código ya fue usado en celdas.
export const valorNota = pgTable(
  'valor_nota',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    codigo: varchar('codigo', { length: 20 }).notNull(),
    nombre: text('nombre').notNull(),
    equivalenciaNumerica: integer('equivalencia_numerica'),
    orden: integer('orden').notNull().default(0),
    activo: boolean('activo').notNull().default(true),
    configurable: boolean('configurable').notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    unique('valor_nota_codigo_uq').on(t.codigo),
    check('valor_nota_codigo_no_vacio_check', sql`length(trim(${t.codigo})) > 0`),
  ],
);

// REGISTRO_NOTA_REVISION: cada corrección conserva el dato anterior (DER §4).
export const registroNotaRevision = pgTable('registro_nota_revision', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  registroNotaId: integer('registro_nota_id')
    .notNull()
    .references(() => registroNota.id, { onDelete: 'restrict' }),
  valorAnterior: text('valor_anterior'),
  autorId: integer('autor_id')
    .notNull()
    .references(() => usuario.id, { onDelete: 'restrict' }),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
  ...timestamps(),
});

export const columnaSaber = pgTable(
  'columna_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    columnaId: integer('columna_id')
      .notNull()
      .references(() => columnaNota.id, { onDelete: 'restrict' }),
    comisionSaberId: integer('comision_saber_id')
      .notNull()
      .references(() => comisionSaber.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [unique('columna_saber_columna_comision_saber_uq').on(t.columnaId, t.comisionSaberId)],
);
