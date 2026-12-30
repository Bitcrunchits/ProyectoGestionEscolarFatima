import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import { registroNota, valorNota } from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { traducirErrorPg } from '../../common/db-errors';
import type { ActualizarValorNota, CrearValorNota } from './valor-nota.dto';

/** Fila del catálogo valor_nota tal como se expone (sin datos sensibles). */
export type ValorNotaVista = typeof valorNota.$inferSelect;

/**
 * T2 (S2 de flujo-docente-r211): catálogo valor_nota — la escala de la
 * celda de Registros. Sembrado idempotente (db/seed.ts, configurable=true
 * para que Preceptoría renombre/desactive); extensible con filas nuevas de
 * la institución (también configurables). El borrado es SUAVE (activo=false)
 * cuando el código ya fue usado en registro_nota (el historial lo conserva
 * como texto) y FÍSICO cuando nunca se usó (204).
 */
@Injectable()
export class ValorNotaService {
  readonly valores: CrudTabla<typeof valorNota>;
  private readonly db: Database;

  constructor(@Inject(DB) db: Database) {
    this.db = db;
    this.valores = new CrudTabla(db, valorNota, { nombreRecurso: 'valor de nota' });
  }

  /**
   * Catálogo completo — INCLUYE inactivos (Preceptoría los gestiona y los
   * dropdowns filtran por activo), orden natural por orden, id. Lectura
   * para cualquier usuario autenticado (JwtAuthGuard global).
   */
  listar(): Promise<ValorNotaVista[]> {
    return this.db.select().from(valorNota).orderBy(asc(valorNota.orden), asc(valorNota.id));
  }

  /** Alta de valor (Preceptoría/Administración); duplicado → 409 (23505). */
  crear(data: CrearValorNota): Promise<ValorNotaVista> {
    return this.valores.crear({
      codigo: data.codigo,
      nombre: data.nombre,
      equivalenciaNumerica: data.equivalenciaNumerica ?? null,
      orden: data.orden ?? 0,
      activo: data.activo ?? true,
      // Filas creadas por la institución: suyas, configurables (S2).
      configurable: true,
    });
  }

  /** Edición: nombre/equivalencia/orden/activo (el código no se toca). */
  actualizar(id: number, data: ActualizarValorNota): Promise<ValorNotaVista> {
    const cambios: Partial<typeof valorNota.$inferInsert> = {};
    if (data.nombre !== undefined) cambios.nombre = data.nombre;
    if (data.equivalenciaNumerica !== undefined) {
      cambios.equivalenciaNumerica = data.equivalenciaNumerica;
    }
    if (data.orden !== undefined) cambios.orden = data.orden;
    if (data.activo !== undefined) cambios.activo = data.activo;
    return this.valores.actualizar(id, cambios);
  }

  /**
   * Borrado (S2): SUAVE — activo=false, devuelve la fila actualizada —
   * cuando el código ya fue usado en registro_nota (valor = código,
   * historia incluida); FÍSICO (devuelve soft=false → 204) cuando nunca se
   * usó. valor_nota no tiene FKs entrantes: la referencia es por texto.
   */
  async eliminar(id: number): Promise<{ soft: boolean; valor: ValorNotaVista | null }> {
    const fila = await this.valores.detalle(id);
    const [referencia] = await this.db
      .select({ id: registroNota.id })
      .from(registroNota)
      .where(eq(registroNota.valor, fila.codigo))
      .limit(1);
    if (referencia !== undefined) {
      const [actualizada] = await this.db
        .update(valorNota)
        .set({ activo: false, updatedAt: new Date() })
        .where(eq(valorNota.id, id))
        .returning();
      // returning() de un UPDATE por PK siempre trae la fila.
      return { soft: true, valor: actualizada as ValorNotaVista };
    }
    try {
      await this.db.delete(valorNota).where(eq(valorNota.id, id));
    } catch (error) {
      traducirErrorPg(error);
    }
    return { soft: false, valor: null };
  }
}
