import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core';
import { rolUsuarioEnum, timestamps } from './common';
import { comision } from './comision';

// USUARIO: DNI único como clave de acceso (ADR 0016); email secundario.
export const usuario = pgTable(
  'usuario',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    dni: varchar('dni', { length: 20 }).notNull(),
    email: text('email'),
    nombre: text('nombre').notNull(),
    apellido: text('apellido').notNull(),
    rol: rolUsuarioEnum('rol').notNull(),
    activo: boolean('activo').notNull().default(true),
    versionCredenciales: integer('version_credenciales').notNull().default(1),
    debeCambiarContrasena: boolean('debe_cambiar_contrasena').notNull().default(true),
    passwordHash: text('password_hash').notNull(),
    ...timestamps(),
  },
  (t) => [
    unique('usuario_dni_uq').on(t.dni),
    unique('usuario_email_uq').on(t.email),
    check('usuario_dni_no_vacio_check', sql`length(trim(${t.dni})) > 0`),
    check('usuario_version_credenciales_check', sql`${t.versionCredenciales} > 0`),
  ],
);

// REFRESH_TOKEN: refresh revocable guardado hasheado (ADR 0016).
export const refreshToken = pgTable(
  'refresh_token',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
    revocadoEn: timestamp('revocado_en', { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    unique('refresh_token_hash_uq').on(t.tokenHash),
    index('refresh_token_usuario_idx').on(t.usuarioId),
  ],
);

// AUDIT_LOG: trazabilidad de eventos de dominio (ADR 0016); detalle JSONB.
export const auditLog = pgTable(
  'audit_log',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    autorId: integer('autor_id').references(() => usuario.id, { onDelete: 'restrict' }),
    accion: varchar('accion', { length: 100 }).notNull(),
    recurso: varchar('recurso', { length: 60 }).notNull(),
    recursoId: varchar('recurso_id', { length: 100 }),
    fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
    detalle: jsonb('detalle'),
    ...timestamps(),
  },
  (t) => [
    index('audit_log_recurso_idx').on(t.recurso, t.recursoId),
    index('audit_log_autor_idx').on(t.autorId),
  ],
);

// ASIGNACION_DOCENTE alimenta «Mis materias» (DER §2).
export const asignacionDocente = pgTable(
  'asignacion_docente',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'restrict' }),
    comisionId: integer('comision_id')
      .notNull()
      .references(() => comision.id, { onDelete: 'restrict' }),
    vigenciaDesde: date('vigencia_desde').notNull(),
    vigenciaHasta: date('vigencia_hasta'),
    ...timestamps(),
  },
  (t) => [
    unique('asignacion_docente_usuario_comision_desde_uq').on(
      t.usuarioId,
      t.comisionId,
      t.vigenciaDesde,
    ),
    check(
      'asignacion_docente_vigencia_check',
      sql`${t.vigenciaHasta} is null or ${t.vigenciaHasta} >= ${t.vigenciaDesde}`,
    ),
  ],
);
