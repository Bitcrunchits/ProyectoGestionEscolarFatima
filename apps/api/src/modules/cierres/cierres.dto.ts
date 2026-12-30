import { z } from 'zod';

/**
 * T4 (S5 de flujo-docente-r211): cierres de informes y cuatrimestres.
 * DTOs zod parseados en el controlador ANTES del servicio (ADR 0015).
 */

/** tipo_informe (enum del DER §7): conceptual (informe cualitativo),
 * cuatrimestral (cierre con nota) y final (período complementario, la 5.ª
 * instancia que crea Preceptoría, L2). */
export const tipoCorteSchema = z.enum(['conceptual', 'cuatrimestral', 'final']);
export type TipoCorte = z.infer<typeof tipoCorteSchema>;

/** Alta de instancia de corte (Preceptoría/Admin, L2: «4, 5 o los que
 * quieran… editables por preceptoría»). */
export const crearCorteSchema = z.object({
  numero: z.number({ message: 'numero es requerido' }).int().positive('numero debe ser un entero positivo'),
  tipo: tipoCorteSchema,
});

/** Edición de instancia de corte: numero y/o tipo. */
export const actualizarCorteSchema = z
  .object({
    numero: z.number().int().positive('numero debe ser un entero positivo').optional(),
    tipo: tipoCorteSchema.optional(),
  })
  .refine((d) => d.numero !== undefined || d.tipo !== undefined, {
    message: 'enviá numero y/o tipo',
  });

/**
 * Exigidos del corte (docente de la comisión, S3/L2): comisionSaberIds es
 * la selección explícita (reemplazo completo de saber_requerido_corte para
 * esa comisión); incluirComunes suma TODOS los saberes comunes del
 * catálogo de la comisión (informes cualitativos, «1.5»/tabla 1 del doc).
 */
export const exigidosSchema = z.object({
  comisionSaberIds: z.array(z.number().int().positive()).default([]),
  incluirComunes: z.boolean().optional(),
});
export type ExigidosCorte = z.infer<typeof exigidosSchema>;

/** Edición de un informe de trayectoria: valoración y/o comentario. */
export const informePatchSchema = z
  .object({
    valoracion: z.string().min(1).optional(),
    comentarios: z.string().nullable().optional(),
  })
  .refine((d) => d.valoracion !== undefined || d.comentarios !== undefined, {
    message: 'enviá valoracion y/o comentarios',
  });
export type InformePatch = z.infer<typeof informePatchSchema>;
