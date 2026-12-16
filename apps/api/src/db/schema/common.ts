import { pgEnum, timestamp } from 'drizzle-orm/pg-core';
import { ROLES_LIST, type Rol } from '@fatima/shared';

/**
 * Convenciones del modelo de datos (docs/architecture/data-model.md):
 * - tablas y columnas en snake_case; FK "<tabla_singular>_id";
 * - PK entera identity;
 * - toda tabla lleva created_at/updated_at (helper timestamps());
 * - FK con ON DELETE RESTRICT por defecto;
 * - JSONB solo en staging de importación y detalle de AUDIT_LOG (ADR 0004/0016).
 */
export const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Enums nativos de Postgres (pgEnum) para los catálogos cerrados por ADR:
// rol de usuario (coherente con ROLES de @fatima/shared, ADR 0009),
// estado de seguimiento, origen de evidencia y tipo de informe.
// Los estados abiertos o TBD del modelo (estado de ciclo lectivo, tipo de dato,
// origen de lote, estado de importación, etc.) quedan como varchar para no
// cerrar catálogos que todavía define la institución o el backend.
export const rolUsuarioEnum = pgEnum('rol_usuario', [...ROLES_LIST] as [Rol, ...Rol[]]);
export const estadoSeguimientoEnum = pgEnum('estado_seguimiento', [
  'apropiado',
  'pendiente',
  'sin_evaluar',
]);
export const origenEvidenciaEnum = pgEnum('origen_evidencia', [
  'registro_nota',
  'clase',
  'evaluacion_confirmada',
]);
// Momentos del DER §7 (informe 1 conceptual, cortes 2 y 4, informe 3): la
// taxonomía fina queda TBD (owner: institución); el enum fija las tres familias.
export const tipoInformeEnum = pgEnum('tipo_informe', ['conceptual', 'cuatrimestral', 'final']);
