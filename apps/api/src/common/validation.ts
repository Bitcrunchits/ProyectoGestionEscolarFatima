import { BadRequestException } from '@nestjs/common';
import type { ZodType } from 'zod';

/**
 * Validación zod en controladores/handlers, ANTES del servicio (ADR 0015:
 * lección del login — el guard corre primero, pero el parse dentro del
 * handler SÍ es alcanzable para rutas no-passport). Un DTO inválido produce
 * 400 problem+json (ProblemDetailsFilter) con detalle por campo en `fields`
 * (ADR 0014).
 */
export function parsearDto<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestConCampos(parsed.error.issues);
  }
  return parsed.data;
}

/**
 * 400 con `fields` {campo: mensaje}; el ProblemDetailsFilter lo serializa
 * como problem+json con detalle por campo.
 */
export class BadRequestConCampos extends BadRequestException {
  constructor(issues: Array<{ path: PropertyKey[]; message: string }>) {
    super({
      message: 'DTO inválido: revise los campos indicados',
      fields: camposDeIssues(issues),
    });
  }
}

export function camposDeIssues(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const clave = issue.path.filter((p): p is string | number => typeof p === 'string' || typeof p === 'number');
    const campo = clave.length > 0 ? clave.join('.') : '_';
    // El primer mensaje por campo gana: zod emite varios issues por
    // transformaciones encadenadas sobre la misma clave.
    if (fields[campo] === undefined) {
      fields[campo] = issue.message;
    }
  }
  return fields;
}
