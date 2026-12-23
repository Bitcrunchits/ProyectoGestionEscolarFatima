import { asc, eq, sql } from 'drizzle-orm';
import type { PgColumn, PgTable, TableConfig } from 'drizzle-orm/pg-core';
import { NotFoundException } from '@nestjs/common';
import type { Database } from '../db/client';
import { traducirErrorPg } from './db-errors';

/**
 * Tabla con PK `id` (entero identity, convención del modelo de datos).
 * Los builders de Drizzle no aceptan un genérico sin resolver como fuente;
 * por eso cada método copia la tabla a este tipo concreto y casttea el
 * resultado al tipo inferido de T (los casts viven solo en esta capa).
 */
type TablaConId = PgTable<TableConfig> & { id: PgColumn };

export interface OpcionesCrud {
  /** Nombre legible para mensajes 404 (p. ej. 'ciclo lectivo'). */
  nombreRecurso: string;
}

/**
 * CRUD genérico sobre una tabla Drizzle para los recursos de estructura (S1).
 * Acceso a datos siempre por Drizzle (ADR 0014); unicidad violada (23505) y
 * FK restrict (23503) se traducen a 409 problem+json.
 */
export class CrudTabla<T extends TablaConId> {
  constructor(
    private readonly db: Database,
    private readonly tabla: T,
    private readonly opciones: OpcionesCrud,
  ) {}

  /** Lista paginada offset con orden determinista por id (ADR 0014, S5). */
  async listar(
    page: number,
    pageSize: number,
  ): Promise<{ data: T['_']['inferSelect'][]; total: number }> {
    const tabla: TablaConId = this.tabla;
    const data = (await this.db
      .select()
      .from(tabla)
      .orderBy(asc(tabla.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize)) as T['_']['inferSelect'][];
    const [conteo] = await this.db.select({ total: sql<number>`count(*)::int` }).from(tabla);
    return { data, total: conteo?.total ?? 0 };
  }

  /** Detalle por id; 404 problem+json si no existe. */
  async detalle(id: number): Promise<T['_']['inferSelect']> {
    const tabla: TablaConId = this.tabla;
    const filas = (await this.db
      .select()
      .from(tabla)
      .where(eq(tabla.id, id))
      .limit(1)) as T['_']['inferSelect'][];
    const fila = filas[0];
    if (fila === undefined) {
      throw new NotFoundException(`${this.opciones.nombreRecurso} ${String(id)} no encontrado`);
    }
    return fila;
  }

  /** Insert; 23505 → 409 con el nombre de la restricción violada. */
  async crear(values: T['_']['inferInsert']): Promise<T['_']['inferSelect']> {
    const tabla: TablaConId = this.tabla;
    try {
      const filas = (await this.db
        .insert(tabla)
        .values(values as never)
        .returning()) as T['_']['inferSelect'][];
      // returning() de un INSERT simple siempre trae una fila.
      return filas[0] as T['_']['inferSelect'];
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /** Update parcial; 404 si no existe, 23505/23503 → 409. */
  async actualizar(
    id: number,
    values: Partial<T['_']['inferInsert']>,
  ): Promise<T['_']['inferSelect']> {
    const tabla: TablaConId = this.tabla;
    try {
      const filas = (await this.db
        .update(tabla)
        .set(values as never)
        .where(eq(tabla.id, id))
        .returning()) as T['_']['inferSelect'][];
      const fila = filas[0];
      if (fila === undefined) {
        throw new NotFoundException(`${this.opciones.nombreRecurso} ${String(id)} no encontrado`);
      }
      return fila;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * Borrado físico (ADR 0014: solo sin dependencias). Los hijos están
   * protegidos por FKs ON DELETE RESTRICT: si la fila tiene dependencias el
   * motor responde 23503 y se traduce a 409 «recurso en uso». 404 si no existe.
   */
  async eliminar(id: number): Promise<void> {
    const tabla: TablaConId = this.tabla;
    try {
      const filas = await this.db
        .delete(tabla)
        .where(eq(tabla.id, id))
        .returning({ id: tabla.id });
      if (filas.length === 0) {
        throw new NotFoundException(`${this.opciones.nombreRecurso} ${String(id)} no encontrado`);
      }
    } catch (error) {
      traducirErrorPg(error);
    }
  }
}
