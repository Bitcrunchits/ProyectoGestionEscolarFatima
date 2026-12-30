import { z } from 'zod';
import { idPositivo } from '../estructura/estructura.dto';

/**
 * DTOs zod del módulo programa (S1/S2, DER §5-§6; ADR 0011/0014): catálogo de
 * bloques de contenidos, programa anual compartido por materia+año, bloques
 * habilitados (programa_bloque), unidades y temas. Parsed en el controlador
 * ANTES del servicio; camelCase en JSON.
 */

const nombreNoVacio = z
  .string({ error: 'es requerido' })
  .trim()
  .min(1, 'es requerido')
  .max(200, 'máximo 200 caracteres');

const cuatrimestre = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce
    .number({ error: 'cuatrimestre es requerido y debe ser un número' })
    .int('cuatrimestre debe ser un número entero')
    .refine((v) => v === 1 || v === 2, {
      message: 'cuatrimestre debe ser 1 o 2 (bloque_contenido_cuatrimestre_check)',
    }),
);

const ordenOpcional = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce
    .number({ error: 'orden debe ser un número' })
    .int('orden debe ser un número entero')
    .min(0, 'orden no puede ser negativo')
    .optional(),
);

/**
 * S1: bloque de contenidos (DER §5). cicloFormativo es texto del catálogo del
 * DER («basico»/«orientado»): el schema lo modela como varchar(50) libre.
 * Varios bloques por cuatrimestre permitidos; unicidad (ciclo, código) en DB.
 */
export const crearBloqueContenidoSchema = z.object({
  cicloLectivoId: idPositivo('cicloLectivoId'),
  cicloFormativo: z
    .string({ error: 'cicloFormativo es requerido' })
    .trim()
    .min(1, 'es requerido')
    .max(50, 'máximo 50 caracteres'),
  cuatrimestre,
  codigo: z
    .string({ error: 'codigo es requerido' })
    .trim()
    .min(1, 'es requerido')
    .max(20, 'máximo 20 caracteres'),
  nombre: nombreNoVacio,
});
export const actualizarBloqueContenidoSchema = crearBloqueContenidoSchema.partial();

export const bloqueContenidoFiltrosSchema = z.object({
  cicloLectivoId: idPositivo('cicloLectivoId').optional(),
  cuatrimestre: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce
      .number({ error: 'cuatrimestre debe ser un número' })
      .int('cuatrimestre debe ser un número entero')
      .refine((v) => v === 1 || v === 2, { message: 'cuatrimestre debe ser 1 o 2' })
      .optional(),
  ),
});

/**
 * S2 (S3 de config-materias-ajustes): programa anual POR DIVISIÓN. El
 * cuerpo trae divisionId (cursoId se deriva de la división en el servicio
 * — CAMBIO de DTO: antes {materiaId, cursoId, cicloLectivoId} con programa
 * compartido por año, ADR 0011). La unicidad materia+división+ciclo vive
 * en programa_anual_materia_division_ciclo_uq.
 */
export const crearProgramaSchema = z.object({
  materiaId: idPositivo('materiaId'),
  divisionId: idPositivo('divisionId'),
  cicloLectivoId: idPositivo('cicloLectivoId'),
  versionReferencia: z.string().trim().max(500, 'máximo 500 caracteres').nullish(),
});

export const programaFiltrosSchema = z.object({
  materiaId: idPositivo('materiaId').optional(),
  divisionId: idPositivo('divisionId').optional(),
  cursoId: idPositivo('cursoId').optional(),
  cicloLectivoId: idPositivo('cicloLectivoId').optional(),
});

/**
 * S4 (config-materias-ajustes): importación del programa de otra división
 * del mismo materia+año+ciclo a la comisión indicada en la ruta.
 */
export const importarProgramaSchema = z.object({
  desdeComisionId: idPositivo('desdeComisionId'),
});

/** Habilitación de un bloque de contenidos en el programa (programa_bloque). */
export const crearProgramaBloqueSchema = z.object({
  bloqueContenidoId: idPositivo('bloqueContenidoId'),
  orden: ordenOpcional,
});

/** Unidad dentro de un programa_bloque (DER §6): letra de jerarquía opcional. */
export const crearUnidadSchema = z.object({
  nombre: nombreNoVacio,
  letraJerarquia: z
    .string({ error: 'letraJerarquia debe ser un texto' })
    .trim()
    .max(10, 'máximo 10 caracteres')
    .nullish(),
  orden: ordenOpcional,
});
export const actualizarUnidadSchema = crearUnidadSchema.partial();

/** Tema dentro de una unidad: número de jerarquía opcional. */
export const crearTemaSchema = z.object({
  nombre: nombreNoVacio,
  numeroJerarquia: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce
      .number({ error: 'numeroJerarquia debe ser un número' })
      .int('numeroJerarquia debe ser un número entero')
      .nullish(),
  ),
  orden: ordenOpcional,
});
export const actualizarTemaSchema = crearTemaSchema.partial();

export type CrearBloqueContenido = z.infer<typeof crearBloqueContenidoSchema>;
export type CrearPrograma = z.infer<typeof crearProgramaSchema>;
export type ImportarPrograma = z.infer<typeof importarProgramaSchema>;
export type CrearProgramaBloque = z.infer<typeof crearProgramaBloqueSchema>;
export type CrearUnidad = z.infer<typeof crearUnidadSchema>;
export type CrearTema = z.infer<typeof crearTemaSchema>;
