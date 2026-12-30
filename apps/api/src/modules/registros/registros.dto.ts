import { z } from 'zod';
import { fechaSchema, idPositivo } from '../estructura/estructura.dto';
import { ESTADOS_SEGUIMIENTO } from '../saberes/saberes.dto';

/**
 * DTOs zod del módulo registros (T1: S1-S3; L1/L2 de registros-matriz;
 * T3/S4 de flujo-docente-r211): columnas de evaluación de la comisión
 * (CB1: etiqueta al bloque del programa + tags de saberes, fecha + hora)
 * y guardado de celda de la planilla (catálogo valor_nota + acreditación
 * de tema completo). Parsed en el controlador ANTES del servicio;
 * camelCase en JSON (ADR 0014).
 */

/**
 * S4 (flujo-docente R2.1.1, «1.4»): hora del examen 'HH:MM' (opcional).
 * Formato 24 h estricto — '25:00' responde 400 problem+json.
 */
export const horaSchema = z
  .string({ error: 'hora debe ser un texto HH:MM' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'debe ser una hora válida HH:MM (p. ej. 09:30)');
export type HoraExamen = string;

/**
 * S1 (L1/CB1): alta de columna de evaluación — encabezado, fecha de la
 * evaluación (y hora opcional, S4: se puede crear solo con la fecha y
 * reeditar después) y bloque del programa de la comisión (obligatorio,
 * sin preselección); tags opcionales de saberes del catálogo de la
 * comisión (multi-selección → columna_saber). El identificador estable
 * lo genera el servicio (esquema 'E' + secuencia global con ceros, como
 * los saberes).
 */
export const crearColumnaSchema = z.object({
  encabezado: z
    .string({ error: 'encabezado es requerido' })
    .trim()
    .min(1, 'es requerido')
    .max(200, 'máximo 200 caracteres'),
  fecha: fechaSchema,
  hora: horaSchema.optional(),
  programaBloqueId: idPositivo('programaBloqueId'),
  saberIds: z.array(idPositivo('saberIds[]')).optional(),
});
export type CrearColumna = z.infer<typeof crearColumnaSchema>;

/**
 * S1: edición flexible de la columna — todos los campos opcionales;
 * saberIds presente reemplaza las etiquetas columna_saber por completo
 * (misma semántica que temaIds de la clase). El identificador estable NO
 * es editable (invariante 10 del DER §4). La hora acepta null para
 * limpiarse (S4: se reedita sobre la planilla).
 */
export const actualizarColumnaSchema = crearColumnaSchema
  .partial()
  .extend({
    hora: z.union([horaSchema, z.null()], {
      error: 'hora debe ser una hora válida HH:MM o null',
    }).optional(),
  });
export type ActualizarColumna = z.infer<typeof actualizarColumnaSchema>;

/**
 * S2 (flujo-docente R2.1.1): valor de la celda — un CÓDIGO del catálogo
 * valor_nota (NE, B, MB, OP, AUS, 7, 8, 9, 10, AP, EXE, LIB + los que la
 * institución agregue). La pertenencia al catálogo la valida el servicio
 * contra la base (400 problem+json nombrando el ofensor). La nota NUNCA
 * toca los estados de los saberes: solo se persiste como valor de la celda.
 */
export const valorNotaSchema = z
  .string({ error: 'valor es requerido: un código del catálogo valor_nota (p. ej. MB)' })
  .trim()
  .min(1, 'es requerido')
  .max(20, 'máximo 20 caracteres');
export type ValorNota = string;

/**
 * tipo_valor de registro_nota según el código guardado (S2 de R2.1.1):
 * 'numero' para los códigos numéricos ('7'-'10'), 'ausente' para AUS,
 * 'enc' (no entrega) para NE y 'conceptual' para el resto (B, MB, OP, AP,
 * EXE, LIB…). Los valores históricos previos ('1'-'6', 'ENC', 'Ausente')
 * se conservan tal cual en la base; solo los guardados NUEVOS pasan por
 * el catálogo.
 */
export function tipoValorDe(valor: ValorNota): 'numero' | 'enc' | 'ausente' | 'conceptual' {
  if (/^[0-9]+$/.test(valor)) {
    return 'numero';
  }
  return valor === 'AUS' ? 'ausente' : valor === 'NE' ? 'enc' : 'conceptual';
}

/**
 * S3 (L2 + S2/S4 de R2.1.1): guardado de una celda de la planilla — valor
 * vigente por (matrícula, columna) — un código del catálogo valor_nota —
 * + estados MANUALES por saber taggeado en la columna (solo los
 * etiquetados: un saber sin tag no puede marcarse acá, 422). Si saberes
 * se omite, solo se guarda la nota.
 *
 * S4 («Acreditar tema completo»): acreditarTema aplica el estado a TODOS
 * los saberes taggeados de la columna vinculados a ese tema vía tema_saber
 * (una transición de seguimiento cada uno, misma transacción). El tema
 * debe ser alcanzable desde los saberes taggeados (422 si no); estado
 * solo 'apropiado' — la acreditación parcial son las marcas manuales.
 */
export const guardarCeldaSchema = z.object({
  columnaId: idPositivo('columnaId'),
  matriculaId: idPositivo('matriculaId'),
  valor: valorNotaSchema,
  saberes: z
    .array(
      z.object({
        comisionSaberId: idPositivo('saberes[].comisionSaberId'),
        estado: z.enum(ESTADOS_SEGUIMIENTO, {
          error: `saberes[].estado debe ser uno de: ${ESTADOS_SEGUIMIENTO.join(', ')}`,
        }),
      }),
    )
    .optional(),
  acreditarTema: z
    .object({
      temaId: idPositivo('acreditarTema.temaId'),
      estado: z.literal('apropiado', {
        error: "acreditarTema.estado debe ser 'apropiado'",
      }),
    })
    .optional(),
});
export type GuardarCelda = z.infer<typeof guardarCeldaSchema>;
