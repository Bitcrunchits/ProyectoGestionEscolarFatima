import { z } from 'zod';
import { BadRequestConCampos } from './validation';

/**
 * Paginación offset (ADR 0014): page desde 1, pageSize por defecto 50,
 * acotado a 100 para no permitir escaneos completos de tablas grandes.
 */
export const PAGE_SIZE_DEFAULT = 50;
export const PAGE_SIZE_MAX = 100;

export const paginacionQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGE_SIZE_MAX, `pageSize máximo ${String(PAGE_SIZE_MAX)}`)
    .default(PAGE_SIZE_DEFAULT),
});

export interface Paginacion {
  page: number;
  pageSize: number;
}

/**
 * Parsea page/pageSize desde query params de Express.
 * Valores inválidos (page=0, pageSize=500) caen en 400 problem+json con
 * detalle por campo, como cualquier otro DTO (ADR 0014).
 */
export function parsearPaginacion(query: Record<string, unknown> | undefined): Paginacion {
  const parsed = paginacionQuerySchema.safeParse(query ?? {});
  if (!parsed.success) {
    throw new BadRequestConCampos(parsed.error.issues);
  }
  return parsed.data;
}

export interface PaginaMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function metaDePagina(page: number, pageSize: number, total: number): PaginaMeta {
  return {
    page,
    pageSize,
    total,
    totalPages: pageSize > 0 ? Math.ceil(total / pageSize) : 0,
  };
}

/**
 * Envelope { data, meta } de listas paginadas (ADR 0014/S5).
 */
export function pagina<T>(data: T[], page: number, pageSize: number, total: number) {
  return { data, meta: metaDePagina(page, pageSize, total) };
}
