import { z } from 'zod';

/**
 * DTOs zod del catálogo valor_nota (T2, S2 de flujo-docente-r211): la escala
 * de la celda de Registros — NE, B, MB, OP, AUS, 7, 8, 9, 10, AP, EXE, LIB
 * sembrados + los que la institución agregue. GET para autenticados (los
 * dropdowns de la celda); escritura (POST/PATCH/DELETE) para
 * ADMIN/PRECEPTORÍA. El CÓDIGO es estable — registro_nota.valor lo referencia
 * como texto — y no se edita (solo nombre/equivalencia/orden/activo).
 * Parsed en el controlador ANTES del servicio; camelCase (ADR 0014).
 */

const codigoValor = z
  .string({ error: 'codigo es requerido' })
  .trim()
  .min(1, 'es requerido')
  .max(20, 'máximo 20 caracteres');

const nombreValor = z
  .string({ error: 'nombre es requerido' })
  .trim()
  .min(1, 'es requerido')
  .max(100, 'máximo 100 caracteres');

/** Nota numérica equivalente para informes; null = sin equivalencia. */
const equivalenciaNumerica = z.preprocess(
  (v) => (v === '' || v === null ? null : v),
  z.coerce
    .number({ error: 'equivalenciaNumerica debe ser un número entero 1-10 o null' })
    .int('equivalenciaNumerica debe ser un entero')
    .min(1, 'equivalenciaNumerica debe ser 1-10')
    .max(10, 'equivalenciaNumerica debe ser 1-10')
    .nullish(),
);

const ordenValor = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce
    .number({ error: 'orden debe ser un número entero >= 0' })
    .int('orden debe ser un entero')
    .min(0, 'orden debe ser >= 0')
    .optional(),
);

/** Alta de valor del catálogo (Preceptoría/Administración, S2). */
export const crearValorNotaSchema = z.object({
  codigo: codigoValor,
  nombre: nombreValor,
  equivalenciaNumerica,
  orden: ordenValor,
  activo: z.boolean({ error: 'activo debe ser true o false' }).optional(),
});
export type CrearValorNota = z.infer<typeof crearValorNotaSchema>;

/**
 * Edición del valor (S2: renombrar/desactivar/reordenar). El código NO se
 * edita: registro_nota.valor lo referencia como texto. equivalenciaNumerica
 * null limpia la equivalencia; ausente no la toca.
 */
export const actualizarValorNotaSchema = z.object({
  nombre: nombreValor.optional(),
  equivalenciaNumerica,
  orden: ordenValor,
  activo: z.boolean({ error: 'activo debe ser true o false' }).optional(),
});
export type ActualizarValorNota = z.infer<typeof actualizarValorNotaSchema>;
