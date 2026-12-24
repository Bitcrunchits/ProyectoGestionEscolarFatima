import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, ne } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  area,
  asignacionDocente,
  cicloFormativo,
  cicloLectivo,
  comision,
  curso,
  division,
  estadoAsistencia,
  materia,
  turno,
} from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { hoyISO } from '../../common/fechas';

/**
 * S1: datos maestros de estructura (ADR 0009/0010). Un CrudTabla por recurso
 * (misma base por la que andan las rutas): ciclo lectivo → turno → ciclo
 * formativo → curso → división; área → materia; comisión = materia+división;
 * asignación docente alimenta «Mis materias» (DER §2).
 */
@Injectable()
export class EstructuraService {
  readonly ciclosLectivos: CrudTabla<typeof cicloLectivo>;
  readonly turnos: CrudTabla<typeof turno>;
  readonly ciclosFormativos: CrudTabla<typeof cicloFormativo>;
  readonly cursos: CrudTabla<typeof curso>;
  readonly divisiones: CrudTabla<typeof division>;
  readonly areas: CrudTabla<typeof area>;
  readonly materias: CrudTabla<typeof materia>;
  readonly comisiones: CrudTabla<typeof comision>;
  readonly asignacionesDocente: CrudTabla<typeof asignacionDocente>;
  private readonly db: Database;

  constructor(@Inject(DB) db: Database) {
    this.db = db;
    this.ciclosLectivos = new CrudTabla(db, cicloLectivo, { nombreRecurso: 'ciclo lectivo' });
    this.turnos = new CrudTabla(db, turno, { nombreRecurso: 'turno' });
    this.ciclosFormativos = new CrudTabla(db, cicloFormativo, {
      nombreRecurso: 'ciclo formativo',
    });
    this.cursos = new CrudTabla(db, curso, { nombreRecurso: 'curso' });
    this.divisiones = new CrudTabla(db, division, { nombreRecurso: 'división' });
    this.areas = new CrudTabla(db, area, { nombreRecurso: 'área' });
    this.materias = new CrudTabla(db, materia, { nombreRecurso: 'materia' });
    this.comisiones = new CrudTabla(db, comision, { nombreRecurso: 'comisión' });
    this.asignacionesDocente = new CrudTabla(db, asignacionDocente, {
      nombreRecurso: 'asignación docente',
    });
  }

  /**
   * Vigencia de una asignación (DER §2). vigenciaDesde por defecto hoy para
   * que «Mis materias» la vea de inmediato.
   */
  vigenciaPorDefecto(vigenciaDesde?: string): string {
    return vigenciaDesde ?? hoyISO();
  }

  /**
   * S8: ciclo lectivo activo (el 'abierto') — defaults de los formularios
   * de la web (Preceptoría y docente heredan el ciclo vigente). Datos
   * previos a la invariante pueden tener más de uno abierto: se devuelve el
   * de mayor año.
   */
  async cicloActivo(): Promise<typeof cicloLectivo.$inferSelect | null> {
    const [ciclo] = await this.db
      .select()
      .from(cicloLectivo)
      .where(eq(cicloLectivo.estado, 'abierto'))
      .orderBy(desc(cicloLectivo.anio))
      .limit(1);
    return ciclo ?? null;
  }

  /**
   * S8: alta de ciclo lectivo. Lo crea Secretaría; en el piloto lo hace el
   * ADMIN a su nombre (rol diferido, ADR 0009). Solo UN ciclo 'abierto' a
   * la vez: si ya hay uno abierto y el nuevo nace abierto (estado por
   * defecto de la tabla) → 409.
   */
  async crearCicloLectivo(
    data: { anio: number; estado?: 'abierto' | 'cerrado' },
  ): Promise<typeof cicloLectivo.$inferSelect> {
    const estado = data.estado ?? 'abierto';
    if (estado === 'abierto') {
      await this.exigirSinCicloAbierto();
    }
    return this.ciclosLectivos.crear({ anio: data.anio, estado });
  }

  /**
   * S8: edición de ciclo lectivo (ADMIN). Poner estado 'abierto' mientras
   * OTRO ciclo ya está abierto → 409 (solo un abierto a la vez).
   */
  async actualizarCicloLectivo(
    id: number,
    data: { anio?: number; estado?: 'abierto' | 'cerrado' },
  ): Promise<typeof cicloLectivo.$inferSelect> {
    if (data.estado === 'abierto') {
      await this.exigirSinCicloAbierto(id);
    }
    return this.ciclosLectivos.actualizar(id, data);
  }

  /** Invariante S8: a lo sumo un ciclo 'abierto' (excluyendo `exceptoId`). */
  private async exigirSinCicloAbierto(exceptoId?: number): Promise<void> {
    const condiciones = [eq(cicloLectivo.estado, 'abierto')];
    if (exceptoId !== undefined) {
      condiciones.push(ne(cicloLectivo.id, exceptoId));
    }
    const [abierto] = await this.db
      .select({ id: cicloLectivo.id })
      .from(cicloLectivo)
      .where(and(...condiciones))
      .limit(1);
    if (abierto !== undefined) {
      throw new ConflictException('ya existe un ciclo lectivo abierto');
    }
  }

  /**
   * Catálogo de estados de asistencia sembrado (ADR 0007), para la grilla de
   * toma de asistencia del frontend. Orden fijo por `orden`.
   */
  async estadosAsistencia() {
    return this.db
      .select({
        id: estadoAsistencia.id,
        codigo: estadoAsistencia.codigo,
        nombre: estadoAsistencia.nombre,
        cuentaComoFalta: estadoAsistencia.cuentaComoFalta,
        computoPendiente: estadoAsistencia.computoPendiente,
      })
      .from(estadoAsistencia)
      .orderBy(estadoAsistencia.orden);
  }
}
