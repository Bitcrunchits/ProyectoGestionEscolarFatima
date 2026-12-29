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
 * S2 (L2 «siempre manual»): valores de la celda — escala numérica 1-10
 * (deriva de columna_nota.escala) o los textos institucionales 'ENC' /
 * 'Ausente'. La nota NUNCA toca los estados de los saberes: solo se
 * persiste como valor de la celda.
 */
export const valorNotaSchema = z.union(
  [
    z
      .number({ error: 'valor debe ser un número entero 1-10, ENC o Ausente' })
      .int('valor numérico debe ser un entero 1-10')
      .min(1, 'valor numérico debe ser 1-10')
      .max(10, 'valor numérico debe ser 1-10'),
    z.literal('ENC'),
    z.literal('Ausente'),
  ],
  { error: 'valor debe ser un número entero 1-10, ENC o Ausente' },
);
export type ValorNota = z.infer<typeof valorNotaSchema>;

/** tipo_valor de registro_nota según el valor guardado. */
export function tipoValorDe(valor: ValorNota): 'numero' | 'enc' | 'ausente' {
  if (typeof valor === 'number') {
    return 'numero';
  }
  return valor === 'ENC' ? 'enc' : 'ausente';
}

/**
 * S3 (L2): guardado de una celda de la planilla — valor vigente por
 * (matrícula, columna) + estados MANUALES por saber taggeado en la columna
 * (solo los etiquetados: un saber sin tag no puede marcarse acá, 422). Si
 * saberes se omite, solo se guarda la nota.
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
