import { z } from 'zod';
import { fechaSchema, idPositivo } from '../estructura/estructura.dto';

/**
 * DTOs zod del módulo horario (S3, preceptoria-y-edicion): bloques horarios
 * por división y asignaciones horarias de comisión. Parsed en el controlador
 * ANTES del servicio; camelCase en JSON (ADR 0014).
 */

/** Día de la semana ISO: 1 (lunes) a 7 (domingo) — CHECK de bloque_horario. */
const diaSemana = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce
    .number({ error: 'diaSemana es requerido y debe ser un número' })
    .int('diaSemana debe ser un número entero')
    .min(1, 'diaSemana debe ser 1 (lunes) a 7 (domingo)')
    .max(7, 'diaSemana debe ser 1 (lunes) a 7 (domingo)'),
);

/** Hora de inicio 'HH:MM' (los <input type="time">); se admite 'HH:MM:SS'. */
const horaInicio = z
  .string({ error: 'horaInicio es requerida' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'horaInicio debe ser una hora HH:MM');

const duracionMinutos = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce
    .number({ error: 'duracionMinutos es requerido y debe ser un número' })
    .int('duracionMinutos debe ser un número entero')
    .positive('duracionMinutos debe ser mayor a 0'),
);

/**
 * Bloque horario de una división (DER §2). Unicidad (división, día, hora) en
 * DB (bloque_horario_division_dia_hora_uq) → 23505 se traduce a 409.
 */
export const crearBloqueHorarioSchema = z.object({
  divisionId: idPositivo('divisionId'),
  diaSemana,
  horaInicio,
  duracionMinutos,
});
export const actualizarBloqueHorarioSchema = crearBloqueHorarioSchema.partial();

export const bloquesHorarioFiltrosSchema = z.object({
  divisionId: idPositivo('divisionId').optional(),
});

/**
 * Asignación horaria de una comisión a un bloque (S3). vigenciaDesde por
 * defecto hoy; vigenciaHasta opcional y nunca anterior (validado antes para
 * responder 400 y no un 500 por CHECK, como la asignación docente).
 */
export const crearAsignacionHorariaSchema = z
  .object({
    bloqueHorarioId: idPositivo('bloqueHorarioId'),
    vigenciaDesde: fechaSchema.optional(),
    vigenciaHasta: fechaSchema.nullish(),
  })
  .refine(
    (v) => v.vigenciaHasta == null || v.vigenciaDesde == null || v.vigenciaHasta >= v.vigenciaDesde,
    { message: 'vigenciaHasta no puede ser anterior a vigenciaDesde', path: ['vigenciaHasta'] },
  );
