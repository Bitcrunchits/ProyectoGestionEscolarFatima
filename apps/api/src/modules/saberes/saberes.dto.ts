import { z } from 'zod';
import { idPositivo } from '../estructura/estructura.dto';

/**
 * DTOs zod del módulo saberes (T1/T2: S1, S4, S5, S7; L1/L2 de
 * flujo-docente-r211): catálogo de saberes por PROGRAMA (S1: el saber
 * pertenece al programa y se vincula a temas vía tema_saber), catálogo por
 * comisión (comision_saber), seguimiento por alumno y vista de trayectoria.
 * Parsed en el controlador ANTES del servicio; camelCase en JSON (ADR 0014).
 */

/** Estados del enum estado_seguimiento (DER §6, schema common.ts). */
export const ESTADOS_SEGUIMIENTO = ['apropiado', 'pendiente', 'sin_evaluar'] as const;
export type EstadoSeguimiento = (typeof ESTADOS_SEGUIMIENTO)[number];

/** Orígenes del enum origen_evidencia (DER §6, schema common.ts). */
export const ORIGENES_EVIDENCIA = ['evaluacion_confirmada', 'clase', 'registro_nota'] as const;
export type OrigenEvidencia = (typeof ORIGENES_EVIDENCIA)[number];

const textoSaber = z
  .string({ error: 'texto es requerido' })
  .trim()
  .min(1, 'es requerido')
  .max(2000, 'máximo 2000 caracteres');

const nodalMinimo = z
  .boolean({ error: 'nodalMinimo debe ser true o false' })
  .optional();

/** S1 (flujo-docente L2): ids de temas para el multi-vínculo tema_saber. */
const temaIds = z.array(idPositivo('temaIds[]')).optional();

/**
 * S1 (flujo-docente R2.1.1 L2): alta de saber a NIVEL PROGRAMA — el saber
 * pertenece al programa anual y se vincula opcionalmente a uno o más temas
 * del MISMO programa vía tema_saber (422 si algún tema es de otro programa).
 * El identificador estable lo genera el servicio; programa_anual_id viene
 * de la URL (input de cliente ignorado); unidad_id queda null (columna
 * legacy de la decisión anterior «saber por unidad»).
 */
export const crearSaberSchema = z.object({
  texto: textoSaber,
  nodalMinimo,
  temaIds,
});
export type CrearSaber = z.infer<typeof crearSaberSchema>;

/**
 * DEPRECADO (S1): alias de compatibilidad del alta por unidad
 * (POST /unidades/:id/saberes, consumido por la web hasta Registros v2).
 * Crea el saber a nivel programa (de la unidad) y lo vincula a TODOS los
 * temas de esa unidad — misma traducción que el backfill de la migración
 * 0004. Sin temaIds: la unidad no elige temas.
 */
export const crearSaberDeUnidadSchema = z.object({
  texto: textoSaber,
  nodalMinimo,
});
export type CrearSaberDeUnidad = z.infer<typeof crearSaberDeUnidadSchema>;

/**
 * S7 (L2) + S1 (flujo-docente R2.1.1): edición del saber — texto, marca de
 * prioritario (nodalMinimo) y temaIds, que reemplaza los vínculos tema_saber
 * POR COMPLETO (misma semántica que los tags de saberes de las columnas).
 * El identificador estable NO es editable (DER §5, invariante 10); cambiar
 * el texto incrementa revision_actual (rastro mínimo de revisiones).
 */
export const actualizarSaberSchema = z.object({
  texto: textoSaber.optional(),
  nodalMinimo,
  temaIds,
});
export type ActualizarSaber = z.infer<typeof actualizarSaberSchema>;

/**
 * S5 (DER §6): registro/actualización del estado vigente de un saber para
 * una matrícula de la comisión, con evidencia fechada opcional (origen
 * polimórfico tipo+id). estado debe ser del enum estado_seguimiento.
 */
export const registrarSeguimientoSchema = z.object({
  matriculaId: idPositivo('matriculaId'),
  comisionSaberId: idPositivo('comisionSaberId'),
  estado: z.enum(ESTADOS_SEGUIMIENTO, {
    error: `estado debe ser uno de: ${ESTADOS_SEGUIMIENTO.join(', ')}`,
  }),
  evidencia: z
    .object({
      origenTipo: z.enum(ORIGENES_EVIDENCIA, {
        error: `evidencia.origenTipo debe ser uno de: ${ORIGENES_EVIDENCIA.join(', ')}`,
      }),
      origenId: idPositivo('evidencia.origenId').optional(),
      resultado: z
        .string({ error: 'evidencia.resultado debe ser un texto' })
        .trim()
        .max(50, 'máximo 50 caracteres')
        .optional(),
    })
    .optional(),
});
export type RegistrarSeguimiento = z.infer<typeof registrarSeguimientoSchema>;

/** Orígenes de una propuesta de saber (T3/S6, DER §5 «Proponer saber»). */
export const ORIGENES_PROPUESTA = ['libro_aula', 'registros'] as const;
export type OrigenPropuesta = (typeof ORIGENES_PROPUESTA)[number];

/**
 * T3 (S6, DER §5): propuesta de saber desde el libro de aula o los
 * Registros. El tema es opcional; el programa anual lo deriva el servicio
 * del programa de la comisión (materia+año+ciclo, ADR 0011).
 */
export const crearPropuestaSchema = z.object({
  texto: textoSaber,
  temaId: idPositivo('temaId').optional(),
  origen: z.enum(ORIGENES_PROPUESTA, {
    error: `origen debe ser uno de: ${ORIGENES_PROPUESTA.join(', ')}`,
  }),
});
export type CrearPropuesta = z.infer<typeof crearPropuestaSchema>;

/**
 * T3 (S6): revisión de la propuesta en Configuración de materias — alta
 * como saber nuevo (requiere la unidad destino) o vínculo con un saber
 * existente del mismo programa (requiere saberId).
 */
export const resolverPropuestaSchema = z.object({
  accion: z.enum(['vincular', 'crear'], {
    error: 'accion debe ser vincular o crear',
  }),
  saberId: idPositivo('saberId').optional(),
  unidadId: idPositivo('unidadId').optional(),
});
export type ResolverPropuesta = z.infer<typeof resolverPropuestaSchema>;
