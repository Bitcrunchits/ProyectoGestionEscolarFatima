import { z } from 'zod';
import { paginacionQuerySchema } from '../../common/pagination';
import { fechaSchema, idPositivo } from '../estructura/estructura.dto';

const nombreNoVacio = z
  .string()
  .trim()
  .min(1, 'es requerido')
  .max(200, 'máximo 200 caracteres');

/**
 * S2: alta manual de alumno con primera matrícula (ADR 0010).
 * `dni` se acepta en el DTO para el futuro pero hoy NO se persiste: el modelo
 * (DER §1) no tiene columna de DNI ni en ALUMNO ni en LEGAJO, y esta slice no
 * inventa columnas. La matrícula usa la división y la vigencia indicadas.
 */
export const crearAlumnoSchema = z.object({
  nombre: nombreNoVacio,
  apellido: nombreNoVacio,
  dni: z
    .string()
    .trim()
    .max(20, 'máximo 20 caracteres')
    .optional()
    // Documentado: ignorado por ahora (sin columna en el modelo).
    .transform((v) => (v === '' ? undefined : v)),
  divisionId: idPositivo('divisionId'),
  vigenciaDesde: fechaSchema.optional(),
});

export type CrearAlumno = z.infer<typeof crearAlumnoSchema>;

/**
 * Nómina de una división: paginada (S5) y con búsqueda ?q= por nombre o
 * apellido (DER §1: contiene, case-insensitive).
 */
export const nominaQuerySchema = paginacionQuerySchema.extend({
  q: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined)),
});
