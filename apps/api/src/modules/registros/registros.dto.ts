import { z } from 'zod';
import { fechaSchema, idPositivo } from '../estructura/estructura.dto';
import { ESTADOS_SEGUIMIENTO } from '../saberes/saberes.dto';

/**
 * DTOs zod del módulo registros (T1: S1-S3; L1/L2 de registros-matriz):
 * columnas de evaluación de la comisión (CB1: etiqueta al bloque del
 * programa + tags de saberes) y guardado de celda de la planilla.
 * Parsed en el controlador ANTES del servicio; camelCase en JSON (ADR 0014).
 */

/**
 * S1 (L1/CB1): alta de columna de evaluación — encabezado, fecha de la
 * evaluación y bloque del programa de la comisión (obligatorio, sin
 * preselección); tags opcionales de saberes del catálogo de la comisión
 * (multi-selección → columna_saber). El identificador estable lo genera el
 * servicio (esquema 'E' + secuencia global con ceros, como los saberes).
 */
export const crearColumnaSchema = z.object({
  encabezado: z
    .string({ error: 'encabezado es requerido' })
    .trim()
    .min(1, 'es requerido')
    .max(200, 'máximo 200 caracteres'),
  fecha: fechaSchema,
  programaBloqueId: idPositivo('programaBloqueId'),
  saberIds: z.array(idPositivo('saberIds[]')).optional(),
});
export type CrearColumna = z.infer<typeof crearColumnaSchema>;

/**
 * S1: edición flexible de la columna — todos los campos opcionales;
 * saberIds presente reemplaza las etiquetas columna_saber por completo
 * (misma semántica que temaIds de la clase). El identificador estable NO
 * es editable (invariante 10 del DER §4).
 */
export const actualizarColumnaSchema = crearColumnaSchema.partial();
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
 * S3 (L2 + S2 de R2.1.1): guardado de una celda de la planilla — valor
 * vigente por (matrícula, columna) — un código del catálogo valor_nota —
 * + estados MANUALES por saber taggeado en la columna (solo los
 * etiquetados: un saber sin tag no puede marcarse acá, 422). Si saberes se
 * omite, solo se guarda la nota.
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
});
export type GuardarCelda = z.infer<typeof guardarCeldaSchema>;
