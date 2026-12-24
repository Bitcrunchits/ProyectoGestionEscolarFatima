import { z } from 'zod';
import { fechaSchema, idPositivo } from '../estructura/estructura.dto';
import { paginacionQuerySchema } from '../../common/pagination';

/** Tope de temas etiquetados por clase (S3, DER §3: «etiquetas»). */
export const TEMA_IDS_MAX = 20;

const temaIds = z
  .array(idPositivo('temaIds[]'))
  .max(TEMA_IDS_MAX, `máximo ${String(TEMA_IDS_MAX)} temas por clase`);

/**
 * S4: alta de clase del libro de aula (DER §3). El número lo propone el
 * servicio (máx. de la comisión + 1); la fecha es obligatoria; firma opcional.
 * S3: la clase se vincula al programa de la comisión (ADR 0011): bloque
 * habilitado (programaBloqueId) y unidad son OBLIGATORIOS; los temas son
 * etiquetas opcionales (máx. TEMA_IDS_MAX) de la unidad declarada.
 */
export const crearClaseSchema = z.object({
  fecha: fechaSchema,
  programaBloqueId: idPositivo('programaBloqueId'),
  unidadId: idPositivo('unidadId'),
  temaIds: temaIds.optional(),
  duracionEfectiva: z
    .preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.coerce
        .number({ error: 'duracionEfectiva debe ser un número' })
        .int()
        .positive('debe ser positiva (minutos)'),
    )
    .nullish(),
  // DER §3: «Escribe el nombre de la actividad realizada» — una clase sin
  // actividad es una fila vacía del libro de aula, no una clase.
  actividadRealizada: z
    .string({ error: 'actividadRealizada es requerida' })
    .trim()
    .min(1, 'la actividad realizada es requerida (DER §3)')
    .max(2000, 'máximo 2000 caracteres'),
  observaciones: z.string().trim().max(2000, 'máximo 2000 caracteres').nullish(),
  firma: z.boolean().optional(),
});

export type CrearClase = z.infer<typeof crearClaseSchema>;

/**
 * S3: la clase admite borrador — «la selección se puede completar más tarde»
 * (DER §3). PATCH sólo del docente asignado a la comisión; todos los campos
 * opcionales. temaIds presente reemplaza las etiquetas por completo.
 */
export const actualizarClaseSchema = z.object({
  programaBloqueId: idPositivo('programaBloqueId').optional(),
  unidadId: idPositivo('unidadId').optional(),
  temaIds: temaIds.optional(),
  duracionEfectiva: z
    .preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.coerce
        .number({ error: 'duracionEfectiva debe ser un número' })
        .int()
        .positive('debe ser positiva (minutos)'),
    )
    .nullish(),
  actividadRealizada: z.string().trim().min(1).max(2000).optional(),
  observaciones: z.string().trim().max(2000).nullish(),
  firma: z.boolean().optional(),
});

export type ActualizarClase = z.infer<typeof actualizarClaseSchema>;

/** Toma de asistencia en batch por matrícula (DER §3, ADR 0007); tope 100. */
export const REGISTROS_MAX = 100;

export const registrarAsistenciaSchema = z.object({
  registros: z
    .array(
      z.object({
        matriculaId: idPositivo('registros[].matriculaId'),
        estadoId: idPositivo('registros[].estadoId'),
      }),
    )
    .min(1, 'registros es requerido (al menos uno)')
    .max(REGISTROS_MAX, `máximo ${String(REGISTROS_MAX)} registros por llamada`),
});

export type RegistrarAsistencia = z.infer<typeof registrarAsistenciaSchema>;
