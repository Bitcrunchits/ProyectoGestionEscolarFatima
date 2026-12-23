import { BadRequestException, ConflictException } from '@nestjs/common';

interface ErrorPg {
  code: string;
  constraint?: string;
  detail?: string;
}

/**
 * Busca un error de PostgreSQL (código 23xxx) en la cadena error → cause.
 * Drizzle envuelve errores del driver; el original queda en `cause`.
 */
export function buscarErrorPg(error: unknown): ErrorPg | null {
  let actual: unknown = error;
  for (let profundidad = 0; profundidad < 5 && actual !== null && actual !== undefined; profundidad++) {
    if (typeof actual === 'object' && 'code' in actual) {
      const candidato = actual as { code?: unknown; constraint?: unknown; detail?: unknown };
      if (typeof candidato.code === 'string' && candidato.code.startsWith('23')) {
        return {
          code: candidato.code,
          constraint: typeof candidato.constraint === 'string' ? candidato.constraint : undefined,
          detail: typeof candidato.detail === 'string' ? candidato.detail : undefined,
        };
      }
    }
    actual = typeof actual === 'object' ? (actual as { cause?: unknown }).cause : null;
  }
  return null;
}

/**
 * Traduce violaciones de constraints de Postgres a problem+json (ADR 0014):
 * - 23505 (unicidad) → 409 nombrando la restricción violada (p. ej.
 *   comision_materia_division_uq, inv. 9).
 * - 23503 (FK restrict) → 409 «recurso en uso» cuando la fila tiene
 *   dependencias (política de borrado de ADR 0014: físico solo sin ellas);
 *   y 400 cuando el INSERT/UPDATE referencia una fila padre inexistente
 *   (detail «is not present in table»).
 * Cualquier otro error se relanza intacto.
 */
export function traducirErrorPg(error: unknown): never {
  const pg = buscarErrorPg(error);
  if (pg?.code === '23505') {
    throw new ConflictException(
      `Ya existe un registro que viola la unicidad (restricción ${pg.constraint ?? 'sin nombre'})`,
    );
  }
  if (pg?.code === '23503') {
    if (pg.detail?.includes('is not present in table')) {
      throw new BadRequestException(
        `No existe el recurso referenciado (restricción ${pg.constraint ?? 'sin nombre'})`,
      );
    }
    throw new ConflictException(
      `El recurso está en uso por otros registros y no puede eliminarse ni modificarse (restricción ${pg.constraint ?? 'sin nombre'})`,
    );
  }
  throw error;
}
