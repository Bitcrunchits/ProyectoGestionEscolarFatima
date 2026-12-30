import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import { estadoSeguimientoEnum, tipoInformeEnum, timestamps } from './common';
import { comision } from './comision';
import { cicloLectivo } from './estructura';
import { matricula } from './legajo';
import { comisionSaber } from './programa';
import { seguimientoSaber } from './seguimiento';
import { usuario } from './usuarios';

export const corteInforme = pgTable(
  'corte_informe',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    cicloLectivoId: integer('ciclo_lectivo_id')
      .notNull()
      .references(() => cicloLectivo.id, { onDelete: 'restrict' }),
    numero: smallint('numero').notNull(),
    tipo: tipoInformeEnum('tipo').notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('corte_informe_ciclo_numero_tipo_uq').on(t.cicloLectivoId, t.numero, t.tipo),
    // S5 (L2 de flujo-docente-r211): Preceptoría puede crear más instancias
    // además de las 4 oficiales (la 5.ª «período complementario», tipo
    // 'final'). El número ya no se topea en 4: la unicidad (ciclo, numero,
    // tipo) mantiene la coherencia del catálogo por ciclo.
    check('corte_informe_numero_check', sql`${t.numero} > 0`),
  ],
);

export const saberRequeridoCorte = pgTable(
  'saber_requerido_corte',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    corteId: integer('corte_id')
      .notNull()
      .references(() => corteInforme.id, { onDelete: 'restrict' }),
    comisionSaberId: integer('comision_saber_id')
      .notNull()
      .references(() => comisionSaber.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (t) => [unique('saber_requerido_corte_corte_comision_saber_uq').on(t.corteId, t.comisionSaberId)],
);

// INFORME_TRAYECTORIA: único por matrícula + comisión + corte (invariante 4).
export const informeTrayectoria = pgTable(
  'informe_trayectoria',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    matriculaId: integer('matricula_id')
      .notNull()
      .references(() => matricula.id, { onDelete: 'restrict' }),
    comisionId: integer('comision_id')
      .notNull()
      .references(() => comision.id, { onDelete: 'restrict' }),
    corteId: integer('corte_id')
      .notNull()
      .references(() => corteInforme.id, { onDelete: 'restrict' }),
    tipo: tipoInformeEnum('tipo').notNull(),
    estado: varchar('estado', { length: 30 }).notNull().default('borrador'),
    valoracion: varchar('valoracion', { length: 20 }),
    comentarios: text('comentarios'),
    docenteId: integer('docente_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    fechaCierre: timestamp('fecha_cierre', { withTimezone: true }),
    publicado: boolean('publicado').notNull().default(false),
    ...timestamps(),
  },
  (t) => [unique('informe_trayectoria_matricula_comision_corte_uq').on(t.matriculaId, t.comisionId, t.corteId)],
);

export const informeSaber = pgTable(
  'informe_saber',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    informeId: integer('informe_id')
      .notNull()
      .references(() => informeTrayectoria.id, { onDelete: 'restrict' }),
    seguimientoId: integer('seguimiento_id')
      .notNull()
      .references(() => seguimientoSaber.id, { onDelete: 'restrict' }),
    estadoAlPublicar: estadoSeguimientoEnum('estado_al_publicar').notNull(),
    etiqueta: text('etiqueta'),
    ...timestamps(),
  },
  (t) => [unique('informe_saber_informe_seguimiento_uq').on(t.informeId, t.seguimientoId)],
);

// INFORME_VERSION: trazabilidad del informe (versionado-informes S1/S2):
// cada generación de borrador, cada edición (docente o corrección de
// Preceptoría) y el envío a Preceptoría guardan una versión con autor y
// fecha. nro es secuencial POR informe (1..n, lo calcula el servicio dentro
// de la misma transacción); origen queda como varchar con check — es un
// catálogo cerrado del dominio, no un enum TBD (convención common.ts).
export const informeVersion = pgTable(
  'informe_version',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    informeId: integer('informe_id')
      .notNull()
      .references(() => informeTrayectoria.id, { onDelete: 'restrict' }),
    nro: integer('nro').notNull(),
    origen: varchar('origen', { length: 20 }).notNull(),
    autorId: integer('autor_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
    valoracion: varchar('valoracion', { length: 20 }),
    comentarios: text('comentarios'),
    ...timestamps(),
  },
  (t) => [
    unique('informe_version_informe_nro_uq').on(t.informeId, t.nro),
    index('informe_version_informe_idx').on(t.informeId),
    check(
      'informe_version_origen_check',
      sql`${t.origen} in ('borrador', 'edicion', 'envio')`,
    ),
    check('informe_version_nro_check', sql`${t.nro} > 0`),
  ],
);

export const resumenAsistenciaDocente = pgTable(
  'resumen_asistencia_docente',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    informeId: integer('informe_id')
      .notNull()
      .references(() => informeTrayectoria.id, { onDelete: 'restrict' }),
    docenteId: integer('docente_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    clasesDadas: integer('clases_dadas').notNull(),
    asistencias: integer('asistencias').notNull(),
    porcentaje: numeric('porcentaje', { precision: 5, scale: 2 }).notNull(),
    faltas: integer('faltas').notNull(),
    faltasIntercambio: integer('faltas_intercambio').notNull(),
    ...timestamps(),
  },
  (t) => [unique('resumen_asistencia_docente_informe_docente_uq').on(t.informeId, t.docenteId)],
);
