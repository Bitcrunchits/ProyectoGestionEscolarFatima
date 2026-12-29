import { z } from 'zod';
import { ROLES_LIST } from '@fatima/shared';

/**
 * DTOs zod del módulo estructura (S1, ADR 0014: camelCase en JSON, validación
 * zod en todo DTO). Parsed en el controlador ANTES del servicio.
 */

export const fechaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'debe ser una fecha ISO 8601 YYYY-MM-DD');

export const idPositivo = (campo: string) =>
  z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: `${campo} es requerido y debe ser un número` })
      .int(`${campo} debe ser un número entero`)
      .positive(`${campo} debe ser un id entero positivo`),
  );
const nombreNoVacio = z.string().trim().min(1, 'es requerido').max(200, 'máximo 200 caracteres');

export const crearCicloLectivoSchema = z.object({
  anio: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: 'anio es requerido y debe ser un número' })
      .int('anio debe ser un año entero')
      .min(2000, 'debe ser un año válido (>= 2000)')
      .max(2100, 'debe ser un año válido (<= 2100)'),
  ),
  estado: z.enum(['abierto', 'cerrado']).optional(),
});
export const actualizarCicloLectivoSchema = crearCicloLectivoSchema.partial();

export const crearTurnoSchema = z.object({
  cicloLectivoId: idPositivo('cicloLectivoId'),
  nombre: nombreNoVacio,
});
export const actualizarTurnoSchema = crearTurnoSchema.partial();

export const crearCicloFormativoSchema = z.object({
  turnoId: idPositivo('turnoId'),
  nombre: nombreNoVacio,
});
export const actualizarCicloFormativoSchema = crearCicloFormativoSchema.partial();

export const crearCursoSchema = z.object({
  cicloFormativoId: idPositivo('cicloFormativoId'),
  numero: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: 'numero es requerido y debe ser un número' })
      .int('numero debe ser un número entero')
      .positive('debe ser un número de curso positivo'),
  ),
});
export const actualizarCursoSchema = crearCursoSchema.partial();

export const crearDivisionSchema = z.object({
  cursoId: idPositivo('cursoId'),
  turnoId: idPositivo('turnoId'),
  nombre: nombreNoVacio,
});
export const actualizarDivisionSchema = crearDivisionSchema.partial();

export const crearAreaSchema = z.object({
  nombre: nombreNoVacio,
});
export const actualizarAreaSchema = crearAreaSchema.partial();

export const crearMateriaSchema = z.object({
  areaId: idPositivo('areaId'),
  nombre: nombreNoVacio,
});
export const actualizarMateriaSchema = crearMateriaSchema.partial();

export const crearComisionSchema = z.object({
  materiaId: idPositivo('materiaId'),
  divisionId: idPositivo('divisionId'),
});
export const actualizarComisionSchema = crearComisionSchema.partial();

/**
 * Vigencia de una asignación docente (DER §2). vigenciaDesde por defecto hoy;
 * vigenciaHasta opcional y nunca anterior a vigenciaDesde (la DB lo exige con
 * asignacion_docente_vigencia_check; aquí se valida antes para responder 400
 * y no un 500 por CHECK violado).
 */
export const crearAsignacionDocenteSchema = z
  .object({
    usuarioId: idPositivo('usuarioId'),
    comisionId: idPositivo('comisionId'),
    vigenciaDesde: fechaSchema.optional(),
    vigenciaHasta: fechaSchema.nullish(),
  })
  .refine(
    (v) => v.vigenciaHasta == null || v.vigenciaDesde == null || v.vigenciaHasta >= v.vigenciaDesde,
    { message: 'vigenciaHasta no puede ser anterior a vigenciaDesde', path: ['vigenciaHasta'] },
  );
export const actualizarAsignacionDocenteSchema = z
  .object({
    vigenciaDesde: fechaSchema.optional(),
    vigenciaHasta: fechaSchema.nullish(),
  })
  .refine(
    (v) => v.vigenciaHasta == null || v.vigenciaDesde == null || v.vigenciaHasta >= v.vigenciaDesde,
    { message: 'vigenciaHasta no puede ser anterior a vigenciaDesde', path: ['vigenciaHasta'] },
  );

/** S3 (preceptoria-y-edicion): filtro por comisión del listado de asignaciones. */
export const asignacionDocenteFiltrosSchema = z.object({
  comisionId: idPositivo('comisionId').optional(),
});

/**
 * S3 (preceptoria-y-edicion): listado de usuarios activos por rol para el
 * select de docentes de la pantalla de asignaciones. rol opcional; inválido
 * → 400 problem+json con detalle por campo.
 */
export const usuariosFiltrosSchema = z.object({
  rol: z
    .enum(ROLES_LIST, {
      error: `rol debe ser uno de: ${ROLES_LIST.join(', ')}`,
    })
    .optional(),
});
